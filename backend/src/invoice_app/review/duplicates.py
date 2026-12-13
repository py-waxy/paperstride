import hashlib
import json
from datetime import UTC, datetime

from sqlalchemy import and_, false, func, or_, select, tuple_
from sqlalchemy.orm import Session

from invoice_app.contracts import DuplicateCandidate, Identity
from invoice_app.database import Approval, Document, Submission, Vendor, database_engine
from invoice_app.review.vendors import canonical_vendor_key
from invoice_app.settings import Settings
from invoice_app.storage import stored_original_path

DUPLICATE_LIMIT = 20


def duplicate_candidates(
    session: Session,
    document: Document,
    vendor: str | None,
    invoice_number: str | None,
    *,
    lock: bool = False,
) -> list[DuplicateCandidate]:
    vendor_key = (
        session.scalar(select(canonical_vendor_key(vendor))) if vendor else None
    )
    if lock:
        lock_keys = []
        if document.sha256:
            lock_keys.append(f"invoice-file:{document.workspace_id}:{document.sha256}")
        if vendor_key and invoice_number:
            lock_keys.append(
                f"invoice-identity:{document.workspace_id}:{json.dumps((vendor_key, invoice_number))}"
            )
        # Use a stable ordering when two approvals need the same pair of locks.
        for key in sorted(lock_keys):
            session.execute(
                select(func.pg_advisory_xact_lock(func.hashtextextended(key, 0)))
            )

    approved = Submission.status == "approved"
    exact = Document.sha256 == document.sha256 if document.sha256 else false()
    earlier = tuple_(Document.created_at, Document.id) < (
        document.created_at,
        document.id,
    )
    same_invoice = (
        and_(
            Vendor.workspace_id == document.workspace_id,
            Vendor.name_key == vendor_key,
            Approval.invoice_number == invoice_number,
        )
        if vendor_key and invoice_number
        else false()
    )
    matches = session.execute(
        select(Document.id, Submission.filename, exact, approved)
        .select_from(Document)
        .join(Submission, Submission.document_id == Document.id)
        .outerjoin(Approval, Approval.document_id == Document.id)
        .outerjoin(Vendor, Vendor.id == Approval.vendor_id)
        .where(
            Document.workspace_id == document.workspace_id,
            Document.id != document.id,
            or_(
                same_invoice,
                and_(
                    exact,
                    or_(
                        approved,
                        and_(
                            earlier,
                            Submission.status.in_(
                                ("queued", "processing", "needs_review")
                            ),
                        ),
                    ),
                ),
            ),
        )
        .order_by(approved.desc(), Document.created_at.desc(), Document.id)
        .limit(DUPLICATE_LIMIT)
    )
    return [
        DuplicateCandidate(
            document_id=identifier,
            filename=filename,
            reason="identical_file" if identical else "vendor_and_number",
            approved=has_approval,
        )
        for identifier, filename, identical, has_approval in matches
    ]


def record_duplicate_decision(
    submission: Submission,
    identity: Identity,
    action: str,
    candidates: list[DuplicateCandidate],
) -> None:
    submission.duplicate_decision = {
        "reviewer": identity.email,
        "reviewer_account_id": str(identity.account_id),
        "action": action,
        "decided_at": datetime.now(UTC).isoformat(),
        "matches": [
            {"document_id": str(candidate.document_id), "reason": candidate.reason}
            for candidate in candidates
        ],
    }


def backfill_file_hashes(settings: Settings) -> tuple[int, int]:
    """Hash available M1 originals using the same file identity as new uploads."""
    engine = database_engine(settings.database_url)
    updated = missing = 0
    try:
        with Session(engine) as session, session.begin():
            documents = session.scalars(
                select(Document)
                .where(Document.sha256.is_(None))
                .execution_options(yield_per=100)
            )
            for document in documents:
                source = stored_original_path(
                    settings.data_dir,
                    document.id,
                    document.workspace_id,
                    document.storage_key,
                )
                try:
                    with source.open("rb") as file:
                        document.sha256 = hashlib.file_digest(
                            file, "sha256"
                        ).hexdigest()
                    updated += 1
                except FileNotFoundError:
                    missing += 1
        return updated, missing
    finally:
        engine.dispose()
