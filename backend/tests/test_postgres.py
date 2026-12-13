import asyncio
import os
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from pathlib import Path
from threading import Barrier
from uuid import UUID, uuid4

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from psycopg import sql
from sqlalchemy import insert, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from invoice_app.api import create_app
from invoice_app.auth import SESSION_COOKIE, create_account, set_workspace_administrator
from invoice_app.contracts import Role, Suggestion
from invoice_app.database import Document, Workspace, database_engine
from invoice_app.settings import Settings
from invoice_app.storage import original_path, write_private_file
from invoice_app.worker import extract_submission, initialize_queue

pytestmark = pytest.mark.integration
FIXTURE_PATH = Path(__file__).with_name("fixtures") / "invoice-0042.pdf"
TEST_PASSWORD = "postgres-integration-test-password"


def credentials(role: Role) -> dict[str, str]:
    return {"email": f"{role}@invoice.test", "password": TEST_PASSWORD}


def sign_in(client: TestClient, role: Role = "reviewer"):
    response = client.post("/api/session", json=credentials(role))
    assert response.status_code == 200, response.text
    return response


@pytest.fixture
def settings(monkeypatch, tmp_path):
    admin_url = os.environ.get("TEST_DATABASE_URL")
    if not admin_url:
        pytest.skip("Set TEST_DATABASE_URL to run PostgreSQL integration checks.")

    database_name = f"invoice_test_{uuid4().hex}"
    with psycopg.connect(admin_url, autocommit=True) as admin:
        admin.execute(
            sql.SQL("CREATE DATABASE {}").format(sql.Identifier(database_name))
        )
        try:
            test_url = (
                make_url(admin_url).set(database=database_name).render_as_string(False)
            )
            monkeypatch.setenv("DATABASE_URL", test_url)
            monkeypatch.setenv("INVOICE_DATA_DIR", str(tmp_path))
            config = Config("alembic.ini")
            command.upgrade(config, "head")
            test_settings = Settings.from_env()
            asyncio.run(initialize_queue(test_settings))
            asyncio.run(initialize_queue(test_settings))
            command.check(config)
            yield test_settings
        finally:
            admin.execute(
                sql.SQL("DROP DATABASE {} WITH (FORCE)").format(
                    sql.Identifier(database_name)
                )
            )


@pytest.fixture
def accounts(settings):
    engine = database_engine(settings.database_url)
    try:
        with Session(engine) as session, session.begin():
            for role in ("reviewer", "records", "submitter"):
                create_account(
                    session, credentials(role)["email"], TEST_PASSWORD, role, "dev"
                )
    finally:
        engine.dispose()


def wait_for(check, seconds=12):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        if check():
            return
        time.sleep(0.1)
    pytest.fail("The worker did not reach the expected state.")


@contextmanager
def running_worker():
    worker = subprocess.Popen([sys.executable, "-m", "invoice_app", "worker"])
    try:
        yield
    finally:
        worker.terminate()
        try:
            worker.wait(timeout=8)
        except subprocess.TimeoutExpired:
            worker.kill()
            worker.wait(timeout=8)


def read_status(client, path, expected):
    wait_for(lambda: client.get(path).json().get("status") == expected)
    return client.get(path).json()


def upload(client, contents, filename="fixture.pdf"):
    response = client.post(
        "/api/documents", files={"file": (filename, contents, "application/pdf")}
    )
    assert response.status_code == 202, response.text
    return f"/api/documents/{response.json()['id']}"


def test_fresh_database_is_ready(settings):
    with TestClient(create_app(settings)) as client:
        response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_password_sign_in_and_session_revocation(settings, accounts):
    origin = {"Origin": settings.ui_origins[0]}
    with TestClient(create_app(settings), headers=origin) as client:
        assert client.post("/api/session", json={"role": "reviewer"}).status_code == 422
        for login in (
            {**credentials("reviewer"), "password": "incorrect"},
            {**credentials("reviewer"), "email": "unknown@invoice.test"},
        ):
            denied = client.post("/api/session", json=login)
            assert denied.status_code == 401
            assert denied.json() == {"detail": "The email or password is incorrect."}
            assert SESSION_COOKIE not in client.cookies
        response = client.post(
            "/api/session",
            json={**credentials("reviewer"), "email": "Reviewer@Invoice.Test"},
        )
        assert response.status_code == 200, response.text
        identity = response.json()
        assert identity["workspace_name"] == "Development"
        assert identity["role"] == "reviewer"
        assert identity["is_administrator"] is False
        token = client.cookies[SESSION_COOKIE]

    with TestClient(create_app(settings), headers=origin) as restarted:
        restarted.cookies.set(SESSION_COOKIE, token)
        assert restarted.get("/api/session").json() == identity
        assert restarted.delete("/api/session").status_code == 204
        restarted.cookies.set(SESSION_COOKIE, token)
        assert restarted.get("/api/session").status_code == 401


def test_administrator_grant_is_workspace_scoped_and_preserves_invoice_role(
    settings, accounts
):
    engine = database_engine(settings.database_url)
    email = credentials("submitter")["email"]
    try:
        with Session(engine) as session, session.begin():
            session.add(Workspace(slug="other", name="Other workspace"))
            session.flush()
            with pytest.raises(ValueError, match="does not belong"):
                set_workspace_administrator(session, email, "other", enabled=True)
            set_workspace_administrator(session, email, "dev", enabled=True)

        origin = {"Origin": settings.ui_origins[0]}
        with TestClient(create_app(settings), headers=origin) as client:
            identity = sign_in(client, "submitter").json()
            assert identity["is_administrator"] is True
            assert identity["role"] == "submitter"
            assert client.get("/api/invoices").status_code == 403

            with Session(engine) as session, session.begin():
                set_workspace_administrator(session, email, "dev", enabled=False)
            assert client.get("/api/session").json()["is_administrator"] is False
    finally:
        engine.dispose()


def test_workspace_and_submitter_boundaries(settings, accounts):
    engine = database_engine(settings.database_url)
    try:
        with Session(engine) as session, session.begin():
            session.add(Workspace(slug="other", name="Other workspace"))
            create_account(
                session,
                "other-reviewer@invoice.test",
                TEST_PASSWORD,
                "reviewer",
                "other",
            )
            create_account(
                session,
                "other-submitter@invoice.test",
                TEST_PASSWORD,
                "submitter",
                "dev",
            )
    finally:
        engine.dispose()

    app = create_app(settings)
    origin = {"Origin": settings.ui_origins[0]}
    fixture = FIXTURE_PATH.read_bytes()
    with (
        TestClient(app, headers=origin) as reviewer,
        TestClient(app, headers=origin) as submitter,
        TestClient(app, headers=origin) as colleague,
        TestClient(app, headers=origin) as other,
        running_worker(),
    ):
        sign_in(reviewer)
        sign_in(submitter, "submitter")
        assert (
            colleague.post(
                "/api/session",
                json={
                    "email": "other-submitter@invoice.test",
                    "password": TEST_PASSWORD,
                },
            ).status_code
            == 200
        )
        assert (
            other.post(
                "/api/session",
                json={
                    "email": "other-reviewer@invoice.test",
                    "password": TEST_PASSWORD,
                },
            ).status_code
            == 200
        )
        path = upload(submitter, fixture)
        assert [row["id"] for row in submitter.get("/api/documents").json()] == [
            path.rsplit("/", 1)[-1]
        ]
        for client in (colleague, other):
            assert client.get("/api/documents").json() == []
            assert client.get(path).status_code == 404
            assert client.post(f"{path}/retry").status_code == 404
        detail = read_status(reviewer, path, "needs_review")
        values = {key: field["value"] for key, field in detail["suggestions"].items()}
        assert other.get(f"{path}/source").status_code == 404
        assert other.post(f"{path}/approve", json=values).status_code == 404
        assert other.post(f"{path}/dismiss-duplicate", json={}).status_code == 404
        approved = reviewer.post(f"{path}/approve", json=values)
        assert approved.status_code == 200, approved.text
        vendor_id = approved.json()["vendor_id"]
        assert (
            other.get("/api/invoices", params={"invoice_number": "INV-0042"}).json()
            == []
        )
        assert other.get("/api/vendors").json() == []
        assert other.get(f"/api/vendors/{vendor_id}").status_code == 404

        other_path = upload(other, fixture)
        other_detail = read_status(other, other_path, "needs_review")
        assert other_detail["duplicates"] == []
        assert reviewer.get(other_path).status_code == 404
        same_invoice = other.post(f"{other_path}/approve", json=values)
        assert same_invoice.status_code == 200, same_invoice.text
        assert same_invoice.json()["vendor_id"] != vendor_id
        assert other.get("/api/invoices").json() == [same_invoice.json()]
        assert reviewer.get("/api/invoices").json() == [approved.json()]


def test_invoice_authorization_approval_and_search(settings, accounts):
    app = create_app(settings)
    origin = {"Origin": settings.ui_origins[0]}
    with (
        TestClient(app, headers=origin) as reviewer,
        TestClient(app, headers=origin) as guest,
    ):
        session_response = sign_in(reviewer)
        assert "httponly" in session_response.headers["set-cookie"].lower()
        workspace_id = UUID(session_response.json()["workspace_id"])
        assert (
            guest.post(
                "/api/session",
                json=credentials("reviewer"),
                headers={"Origin": "https://unrelated.invalid"},
            ).status_code
            == 403
        )
        # Check that a legacy document without an invoice submission stays out of the inbox.
        engine = database_engine(settings.database_url)
        try:
            legacy_id = uuid4()
            with engine.begin() as connection:
                connection.execute(
                    insert(Document),
                    {
                        "id": legacy_id,
                        "storage_key": f"{legacy_id}.pdf",
                        "workspace_id": workspace_id,
                    },
                )
        finally:
            engine.dispose()
        assert reviewer.get("/api/documents").json() == []
        pair = [
            ("file", (f"fixture-{index}.pdf", FIXTURE_PATH.read_bytes()))
            for index in range(2)
        ]
        assert reviewer.post("/api/documents", files=pair).status_code == 422
        assert (
            reviewer.post(
                "/api/documents", files={"file": ("not-a-pdf.pdf", b"not pdf")}
            ).status_code
            == 415
        )

        path = upload(reviewer, FIXTURE_PATH.read_bytes())
        assert guest.get("/api/vendors").status_code == 401
        assert guest.get(path).status_code == 401
        assert guest.get(f"{path}/source").status_code == 401
        sign_in(guest, "records")
        with running_worker():
            detail = read_status(reviewer, path, "needs_review")
        assert guest.get(path).status_code == 404
        assert guest.get(f"{path}/source").status_code == 404
        assert guest.get("/api/vendors").json() == []

        source = reviewer.get(f"{path}/source")
        assert source.content == FIXTURE_PATH.read_bytes()
        assert source.headers["cache-control"] == "private, no-store"
        total = detail["suggestions"]["invoice_total"]
        assert (total["value"], total["raw"], total["page"]) == ("125.40", "125.40", 1)
        assert len(total["box"]) == 4
        values = {name: entry["value"] for name, entry in detail["suggestions"].items()}
        assert guest.post(f"{path}/approve", json=values).status_code == 403
        assert (
            reviewer.post(
                f"{path}/approve", json={**values, "invoice_total": 125.4}
            ).status_code
            == 422
        )
        approval = reviewer.post(f"{path}/approve", json=values)
        assert approval.status_code == 200, approval.text
        assert reviewer.post(f"{path}/approve", json=values).json() == approval.json()
        assert (
            reviewer.post(
                f"{path}/approve", json={**values, "invoice_total": "100.00"}
            ).status_code
            == 409
        )
        assert guest.get(path).json()["invoice"] == approval.json()
        assert guest.get(f"{path}/source").status_code == 200
        filters = {
            "vendor": "example",
            "invoice_number": "0042",
            "date_from": "2026-01-01",
            "date_to": "2026-01-31",
        }
        assert guest.get("/api/invoices", params=filters).json() == [approval.json()]
        assert (
            guest.get("/api/invoices", params={"date_from": "2026-02-01"}).json() == []
        )

        second_path = upload(reviewer, FIXTURE_PATH.read_bytes(), "another-invoice.pdf")
        with running_worker():
            duplicate = read_status(reviewer, second_path, "needs_review")["duplicates"]
        assert duplicate[0]["reason"] == "identical_file"
        second = reviewer.post(
            f"{second_path}/approve",
            json={
                **values,
                "vendor": "example  supply Co.",
                "invoice_number": "INV-0043",
                "duplicate_ids": [duplicate[0]["document_id"]],
            },
        )
        assert second.status_code == 200, second.text
        vendor_id = approval.json()["vendor_id"]
        assert second.json()["vendor_id"] == vendor_id
        assert second.json()["vendor"] == "example  supply Co."
        vendors = guest.get("/api/vendors", params={"q": "EXAMPLE  SUPPLY"}).json()
        assert vendors == [
            {
                "id": vendor_id,
                "name": "Example Supply Co.",
                "invoice_count": 2,
                "latest_invoice_date": "2026-01-15",
            }
        ]
        detail = guest.get(f"/api/vendors/{vendor_id}").json()
        assert {invoice["document_id"] for invoice in detail["invoices"]} == {
            approval.json()["document_id"],
            second.json()["document_id"],
        }
        assert (
            len(
                reviewer.get(
                    "/api/invoices", params={"vendor": "Example  Supply"}
                ).json()
            )
            == 2
        )
        sign_in(reviewer, "submitter")
        assert reviewer.get("/api/vendors").status_code == 403
        assert reviewer.get(f"/api/vendors/{vendor_id}").status_code == 403
        assert guest.delete("/api/session").status_code == 204
        assert guest.get(path).status_code == 401


def test_vendor_migration_links_preexisting_approvals_without_rewriting_values(
    settings,
):
    config = Config("alembic.ini")
    command.downgrade(config, "0002")
    engine = database_engine(settings.database_url)
    records = [
        ("Example Supply Co.", "INV-0010", "2026-01-15"),
        ("EXAMPLE  SUPPLY CO.", "INV-0011", "2026-01-16"),
        ("Example Supply Ltd.", "INV-0012", "2026-01-17"),
    ]
    legacy_source_id = uuid4()
    legacy_source = original_path(settings.data_dir, legacy_source_id)
    fixture = FIXTURE_PATH.read_bytes()
    write_private_file(legacy_source, fixture)
    try:
        with engine.begin() as conn:
            for name, number, stamp in records:
                identifier = legacy_source_id if number == records[0][1] else uuid4()
                conn.execute(
                    text("INSERT INTO documents (id, storage_key) VALUES (:id, :key)"),
                    {"id": identifier, "key": f"{identifier}.pdf"},
                )
                conn.execute(
                    text("""
                    INSERT INTO submissions (document_id, owner, filename, status, attempts, retryable)
                    VALUES (:id, 'reviewer', 'synthetic.pdf', 'approved', 1, false)
                """),
                    {"id": identifier},
                )
                conn.execute(
                    text("""
                    INSERT INTO approvals (document_id, vendor, invoice_number, invoice_date, currency,
                                           invoice_total, reviewer, approved_at, extractor_version, corrections)
                    VALUES (:id, :name, :number, CAST(:stamp AS date), 'USD', '125.40', 'reviewer',
                            CAST(:stamp AS timestamptz), 'digital-invoice-1', '{}')
                """),
                    {"id": identifier, "name": name, "number": number, "stamp": stamp},
                )
        command.upgrade(config, "head")
        command.check(config)
        with engine.connect() as conn:
            approvals = list(
                conn.execute(
                    text("""
                SELECT approvals.vendor, invoice_number, invoice_total, vendors.id, vendors.name,
                       workspaces.slug, documents.workspace_id = vendors.workspace_id AS same_workspace
                FROM approvals JOIN vendors ON vendors.id = approvals.vendor_id
                JOIN documents ON documents.id = approvals.document_id
                JOIN workspaces ON workspaces.id = documents.workspace_id
                ORDER BY invoice_number
            """)
                )
            )
        assert [
            (row.vendor, row.invoice_number, row.invoice_total) for row in approvals
        ] == [(name, number, "125.40") for name, number, _ in records]
        assert approvals[0].id == approvals[1].id != approvals[2].id
        assert approvals[0].name == approvals[1].name == "Example Supply Co."
        assert all(row.slug == "dev" and row.same_workspace for row in approvals)
        with Session(engine) as session, session.begin():
            create_account(
                session,
                credentials("reviewer")["email"],
                TEST_PASSWORD,
                "reviewer",
                "dev",
            )
        with TestClient(
            create_app(settings), headers={"Origin": settings.ui_origins[0]}
        ) as reviewer:
            sign_in(reviewer)
            assert (
                reviewer.get(f"/api/documents/{legacy_source_id}/source").content
                == fixture
            )
        assert legacy_source.read_bytes() == fixture
    finally:
        engine.dispose()


def test_missing_optional_and_required_fields_then_retry_and_replace(
    settings, accounts
):
    app = create_app(settings)
    fixture = FIXTURE_PATH.read_bytes()
    changed = fixture.replace(b"Due date:", b"Memo tag:").replace(
        b"Invoice:", b"Ref. no:"
    )
    assert len(changed) == len(fixture) and changed != fixture
    with TestClient(app, headers={"Origin": settings.ui_origins[0]}) as client:
        workspace_id = UUID(sign_in(client).json()["workspace_id"])
        path = upload(client, changed, "missing-fields.pdf")
        ambiguous = upload(
            client,
            fixture.replace(b"2026-02-14", b"Not listed").replace(
                b"INV-0042", b"INV-0049"
            ),
            "ambiguous-due-date.pdf",
        )
        damaged = upload(client, b"%PDF-1.4\nunreadable", "damaged.pdf")
        retry_path = upload(client, fixture, "retry.pdf")
        original = original_path(
            settings.data_dir,
            UUID(retry_path.split("/")[-1]),
            workspace_id=workspace_id,
        )
        original.unlink()

        with running_worker():
            invoice = read_status(client, path, "needs_review")
            assert invoice["suggestions"]["due_date"]["state"] == "absent"
            assert invoice["suggestions"]["invoice_number"]["state"] == "missing"
            rerun = client.post(f"{path}/retry")
            assert rerun.status_code == 202 and rerun.json()["id"] == invoice["id"]
            assert rerun.json()["status"] == "queued"
            assert (
                read_status(client, path, "needs_review")["suggestions"]
                == invoice["suggestions"]
            )
            values = {
                name: entry["value"] for name, entry in invoice["suggestions"].items()
            }
            assert client.post(f"{path}/approve", json=values).status_code == 422
            approved = client.post(
                f"{path}/approve", json={**values, "invoice_number": "INV-0042"}
            )
            assert approved.status_code == 200 and approved.json()["due_date"] is None
            assert client.post(f"{path}/retry").status_code == 409
            uncertain = read_status(client, ambiguous, "needs_review")
            assert uncertain["suggestions"]["due_date"]["state"] == "ambiguous"
            values = {
                name: entry["value"] for name, entry in uncertain["suggestions"].items()
            }
            assert client.post(f"{ambiguous}/approve", json=values).status_code == 422
            confirmed = client.post(
                f"{ambiguous}/approve", json={**values, "due_date_absent": True}
            )
            assert confirmed.status_code == 200 and confirmed.json()["due_date"] is None
            failed = read_status(client, damaged, "failed")
            assert not failed["can_retry"] and "Upload" in failed["error"]
            assert client.post(f"{damaged}/retry").status_code == 409
            stalled = read_status(client, retry_path, "failed")
            assert stalled["can_retry"]
            original.write_bytes(fixture)
            retry = client.post(f"{retry_path}/retry")
            assert retry.status_code == 202 and retry.json()["id"] == stalled["id"]
            assert (
                read_status(client, retry_path, "needs_review")["id"] == stalled["id"]
            )
        assert len(client.get("/api/documents").json()) == 4


def test_unstorable_suggestions_leave_a_retryable_failure(
    settings, accounts, monkeypatch
):
    app = create_app(settings)
    with TestClient(app, headers={"Origin": settings.ui_origins[0]}) as reviewer:
        workspace_id = UUID(sign_in(reviewer).json()["workspace_id"])
        path = upload(reviewer, FIXTURE_PATH.read_bytes())
        monkeypatch.setattr(
            "invoice_app.worker.extract_invoice",
            lambda _: {
                "invoice_number": Suggestion(state="suggested", value="INV\x000042")
            },
        )
        extract_submission(
            settings, UUID(path.rsplit("/", 1)[-1]), 1, workspace_id=workspace_id
        )
        detail = reviewer.get(path).json()
        assert detail["status"] == "failed" and detail["can_retry"]
        assert "Extracted fields could not be saved" in detail["error"]


def test_concurrent_cross_format_approvals_require_a_duplicate_decision(
    settings, accounts
):
    app = create_app(settings)
    origin = {"Origin": settings.ui_origins[0]}
    batch_barrier = Barrier(2, timeout=10)
    with (
        TestClient(app, headers=origin) as reviewer,
        TestClient(app, headers=origin) as second_reviewer,
        TestClient(app, headers=origin) as submitter,
    ):
        for client in (reviewer, second_reviewer):
            sign_in(client)
        sign_in(submitter, "submitter")

        paths = [
            upload(submitter, FIXTURE_PATH.read_bytes()),
            upload(
                submitter,
                FIXTURE_PATH.with_name("duplicate-0042.docx").read_bytes(),
                "duplicate-0042.docx",
            ),
        ]
        with running_worker():
            details = [read_status(reviewer, path, "needs_review") for path in paths]
        assert all(not detail["duplicates"] for detail in details)

        def approve(client, path, detail):
            values = {key: hit["value"] for key, hit in detail["suggestions"].items()}
            values["vendor"] = "example  supply co."
            batch_barrier.wait()
            return client.post(f"{path}/approve", json=values)

        with ThreadPoolExecutor(max_workers=2) as concurrent:
            requests = [
                concurrent.submit(approve, client, path, detail)
                for client, path, detail in zip(
                    (reviewer, second_reviewer), paths, details, strict=True
                )
            ]
            responses = [request.result(timeout=12) for request in requests]
        assert sorted(response.status_code for response in responses) == [200, 409]
        winner = next(response.json() for response in responses if response.is_success)
        loser_index = next(
            i for i, response in enumerate(responses) if not response.is_success
        )
        loser = paths[loser_index]
        conflict = responses[loser_index].json()["detail"]["duplicates"]
        assert [(row["document_id"], row["reason"]) for row in conflict] == [
            (winner["document_id"], "vendor_and_number")
        ]
        assert submitter.get(loser).json()["duplicates"] == []
        assert submitter.get(f"{loser}/source").status_code == 403
        decision = {"duplicate_ids": [winner["document_id"]]}
        assert (
            submitter.post(f"{loser}/dismiss-duplicate", json=decision).status_code
            == 403
        )
        assert reviewer.post(f"{loser}/dismiss-duplicate", json={}).status_code == 409
        dismissal = reviewer.post(f"{loser}/dismiss-duplicate", json=decision)
        assert dismissal.status_code == 200, dismissal.text
        assert dismissal.json()["status"] == "dismissed"
        assert (
            reviewer.post(f"{loser}/dismiss-duplicate", json=decision).json()
            == dismissal.json()
        )
        assert reviewer.get(
            "/api/invoices", params={"invoice_number": "INV-0042"}
        ).json() == [winner]
        engine = database_engine(settings.database_url)
        try:
            with engine.connect() as connection:
                audit = connection.scalar(
                    text(
                        "SELECT duplicate_decision FROM submissions WHERE document_id = :id"
                    ),
                    {"id": dismissal.json()["id"]},
                )
                assert audit["action"] == "dismissed"
                assert audit["matches"] == [
                    {
                        "document_id": winner["document_id"],
                        "reason": "vendor_and_number",
                    }
                ]
                assert (
                    audit["reviewer"] == credentials("reviewer")["email"]
                    and audit["decided_at"]
                )
        finally:
            engine.dispose()


def test_interrupted_ocr_resumes_the_same_submission_after_restart(settings, accounts):
    pause_during_ocr = """
import time
from invoice_app.extraction import ocr
from invoice_app.__main__ import main

def pause(*args, **kwargs):
    time.sleep(60)

ocr.Popen = pause
main()
"""
    app = create_app(settings)
    with TestClient(app, headers={"Origin": settings.ui_origins[0]}) as reviewer:
        workspace_id = UUID(sign_in(reviewer).json()["workspace_id"])
        contents = FIXTURE_PATH.with_name("invoice-scan.pdf").read_bytes()
        path = upload(reviewer, contents, "invoice-scan.pdf")
        identifier = path.rsplit("/", 1)[-1]
        scratch = (
            settings.data_dir / "workspaces" / str(workspace_id) / "ocr" / identifier
        )
        paused = subprocess.Popen([sys.executable, "-c", pause_during_ocr, "worker"])
        try:
            wait_for(scratch.is_dir)
            assert reviewer.get(path).json()["status"] == "processing"
        finally:
            paused.kill()
            paused.wait(timeout=10)
        assert scratch.is_dir()

        engine = database_engine(settings.database_url)
        try:
            with engine.begin() as connection:
                # Advance the dead worker's heartbeat past the production recovery interval.
                connection.execute(
                    text(
                        "UPDATE invoice_queue.procrastinate_workers SET last_heartbeat = now() - interval '31 seconds'"
                    )
                )
        finally:
            engine.dispose()

        with running_worker():
            detail = read_status(reviewer, path, "needs_review")
        assert detail["id"] == identifier and not scratch.exists()
        assert reviewer.get(f"{path}/source").content == contents
        values = {key: hit["value"] for key, hit in detail["suggestions"].items()}
        approval = reviewer.post(f"{path}/approve", json=values)
        assert approval.status_code == 200, approval.text
        assert reviewer.post(f"{path}/approve", json=values).json() == approval.json()
        assert len(reviewer.get("/api/documents").json()) == 1
        assert reviewer.get("/api/invoices").json() == [approval.json()]


def test_custom_documents_pin_the_schema_and_require_workspace_membership(
    settings, accounts, tmp_path
):
    from docx import Document as WordDocument

    from invoice_app.database import OrganizationOwner

    engine = database_engine(settings.database_url)
    try:
        with Session(engine) as session, session.begin():
            from invoice_app.database import Account

            reviewer = (
                session.query(Account)
                .filter_by(email=credentials("reviewer")["email"])
                .one()
            )
            session.add(
                OrganizationOwner(
                    account_id=reviewer.id, organization_id=reviewer.workspace_id
                )
            )
    finally:
        engine.dispose()

    fixture = tmp_path / "guideline.docx"
    word = WordDocument()
    word.add_paragraph("Title: Team handbook")
    word.add_paragraph("Active: false")
    word.save(fixture)
    origin = {"Origin": settings.ui_origins[0]}
    with (
        TestClient(create_app(settings), headers=origin) as owner,
        TestClient(create_app(settings), headers=origin) as teammate,
    ):
        sign_in(owner)
        sign_in(teammate, "submitter")
        organization = owner.get("/api/workspaces").json()["organizations"][0]
        payload = {
            "organization_id": organization["id"],
            "starter": "blank",
            "permissions": {
                "can_submit": True,
                "can_review": True,
                "can_read_records": True,
            },
        }
        workspace = owner.post(
            "/api/workspaces", json={**payload, "name": "General Guidelines"}
        ).json()
        brand = owner.post(
            "/api/workspaces", json={**payload, "name": "Brand Documents"}
        ).json()
        scope = f"/api/workspaces/{workspace['id']}"
        other_scope = f"/api/workspaces/{brand['id']}"
        assert teammate.get(scope).status_code == 404
        invitation = owner.post(
            scope + "/invitations",
            json={
                "email": credentials("submitter")["email"],
                "permissions": {"can_submit": True},
            },
        ).json()
        assert (
            owner.post("/api/workspaces/accept-invitation", json=invitation).status_code
            == 404
        )
        assert (
            teammate.post(
                "/api/workspaces/accept-invitation", json=invitation
            ).status_code
            == 200
        )
        assert (
            teammate.post(
                "/api/workspaces/accept-invitation", json=invitation
            ).status_code
            == 404
        )
        assert len(teammate.get("/api/workspaces").json()["workspaces"]) == 2

        definition = {
            "name": "Guideline",
            "fields": [
                {"key": "title", "label": "Title", "kind": "text", "required": True},
                {"key": "active", "label": "Active", "kind": "boolean"},
            ],
        }
        assert teammate.post(scope + "/types", json=definition).status_code == 403
        created = owner.post(scope + "/types", json=definition)
        assert created.status_code == 201, created.text
        type_one = created.json()

        def upload(client, path):
            return client.post(
                path + "/documents",
                data={"type_version_id": type_one["version_id"]},
                files={"file": (fixture.name, fixture.read_bytes())},
            )

        assert upload(owner, other_scope).status_code == 404
        uploaded = upload(teammate, scope)
        assert uploaded.status_code == 202, uploaded.text
        document_id = uploaded.json()["id"]
        path = scope + "/documents/" + document_id
        revised = owner.post(
            scope + "/types/" + type_one["id"] + "/versions",
            json={
                **definition,
                "fields": [
                    *definition["fields"],
                    {
                        "key": "owner",
                        "label": "Owner",
                        "kind": "text",
                        "required": True,
                    },
                ],
            },
        )
        assert revised.status_code == 201, revised.text
        assert revised.json()["version"] == 2
        assert upload(owner, scope).status_code == 409
        with running_worker():
            wait_for(lambda: owner.get(path).json().get("status") == "needs_review")
        review = owner.get(path).json()
        assert review["document_type"]["version"] == 1
        assert review["suggestions"]["active"]["value"] == "false"
        assert review["suggestions"]["title"]["location"] == "Paragraph 1"
        assert owner.get(path + "/source").content == fixture.read_bytes()
        assert teammate.get(path + "/source").status_code == 403
        assert owner.get(other_scope + "/documents/" + document_id).status_code == 404
        assert not owner.get("/api/documents").json()
        values = {"title": "Team handbook", "active": None}
        assert (
            owner.post(
                path + "/verify", json={"revision": 0, "values": values}
            ).status_code
            == 409
        )
        assert (
            teammate.post(
                path + "/verify",
                json={"revision": review["revision"], "values": values},
            ).status_code
            == 403
        )
        assert (
            owner.post(
                path + "/verify",
                json={"revision": review["revision"], "values": values},
            ).status_code
            == 422
        )
        result = owner.post(
            path + "/verify",
            json={
                "revision": review["revision"],
                "values": values,
                "absent": ["active"],
            },
        )
        assert result.status_code == 200, result.text
        assert (
            owner.post(
                path + "/verify",
                json={"revision": review["revision"], "values": values},
            ).status_code
            == 409
        )
        assert (
            owner.get(scope + "/records?q=handbook").json()["items"][0]["id"]
            == document_id
        )
        assert owner.get(other_scope + "/records?q=handbook").json()["items"] == []
        assert teammate.get(scope + "/records").status_code == 403
        teammate_id = teammate.get("/api/session").json()["account_id"]
        assert owner.delete(scope + "/members/" + teammate_id).status_code == 204
        assert teammate.get(path).status_code == 404
        assert (
            owner.post(scope + "/types/" + type_one["id"] + "/archive").status_code
            == 204
        )
        assert upload(owner, scope).status_code == 404
        assert owner.get(path).json()["record"] == values
