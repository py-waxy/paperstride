import hashlib
from datetime import date, datetime
from pathlib import Path
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    Request,
    UploadFile,
)
from fastapi.responses import FileResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import Engine, String, cast, or_, select
from sqlalchemy.exc import DBAPIError
from sqlalchemy.orm import Session

from invoice_app.auth import require_membership, require_role, workspace_path
from invoice_app.contracts import (
    ApprovalRequest,
    DocumentDetail,
    DocumentStatus,
    DocumentSummary,
    DuplicateCandidate,
    DuplicateDismissal,
    Identity,
    InvoiceRecord,
    InvoiceValues,
)
from invoice_app.database import (
    Approval,
    Document,
    DocumentType,
    DocumentTypeVersion,
    Submission,
    Vendor,
    VerifiedDocument,
)
from invoice_app.document_types import type_detail, typed_value
from invoice_app.duplicates import duplicate_candidates, record_duplicate_decision
from invoice_app.extraction import MAX_UPLOAD_BODY_BYTES, MAX_UPLOAD_BYTES
from invoice_app.settings import Settings
from invoice_app.storage import (
    document_format,
    original_path,
    stored_original_path,
    write_private_file,
)
from invoice_app.vendors import resolve_vendor
from invoice_app.worker import create_queue, enqueue_invoice
from invoice_app.workspaces import audit

DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def suggested_identity(submission: Submission) -> tuple[str | None, str | None]:
    suggestions = submission.suggestions or {}
    return (
        suggestions.get("vendor", {}).get("value"),
        suggestions.get("invoice_number", {}).get("value"),
    )


def require_current_duplicates(
    candidates: list[DuplicateCandidate], expected_ids: list[UUID]
) -> None:
    if {candidate.document_id for candidate in candidates} != set(expected_ids):
        raise HTTPException(
            409,
            {
                "message": "The duplicate matches changed. Check the current matches before continuing.",
                "duplicates": [
                    candidate.model_dump(mode="json") for candidate in candidates
                ],
            },
        )


def summary(submission: Submission, created_at: datetime) -> DocumentSummary:
    return DocumentSummary(
        id=submission.document_id,
        filename=submission.filename,
        created_at=created_at,
        status=submission.status,
        error=submission.error,
        can_retry=submission.status == "failed" and submission.retryable,
    )


def authorized_submission(
    session: Session,
    document_id: UUID,
    identity: Identity,
    *,
    lock: bool = False,
    source: bool = False,
) -> tuple[Submission, Document]:
    statement = (
        select(Submission, Document)
        .join(Document)
        .where(
            Submission.document_id == document_id,
            Document.workspace_id == identity.workspace_id,
        )
    )
    member = require_membership(session, identity.account_id, identity.workspace_id)
    access = []
    if member.can_review:
        access.append(
            Submission.status == "needs_review"
            if source
            else Submission.status != "approved"
        )
    if member.can_read_records:
        access.append(Submission.status == "approved")
    if member.can_submit and not source:
        access.append(Submission.owner_account_id == identity.account_id)
    if not access:
        raise HTTPException(404, "This document is unavailable.")
    statement = statement.where(or_(*access))
    if lock:
        statement = statement.with_for_update(of=Submission)
    row = session.execute(statement).one_or_none()
    if row is None:
        raise HTTPException(404, "This document is unavailable.")
    submission, document = row
    return submission, document


class VerificationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    revision: int
    values: dict[str, str | None] = Field(max_length=20)
    absent: set[str] = Field(default_factory=set, max_length=20)
    duplicate_ids: list[UUID] = Field(default_factory=list, max_length=20)


def submission_type(session: Session, submission: Submission):
    if submission.type_version_id is None:
        return None
    version = session.get_one(DocumentTypeVersion, submission.type_version_id)
    return type_detail(session.get_one(DocumentType, version.type_id), version)


def workflow_routes(
    settings: Settings, engine: Engine, *, scoped: bool = False
) -> APIRouter:
    router = APIRouter(
        prefix="/api/workspaces/{workspace_id}" if scoped else "/api",
        dependencies=[Depends(workspace_path)] if scoped else None,
    )
    queue = create_queue(settings)

    @router.get("/documents")
    def list_documents(
        request: Request, status: DocumentStatus | None = None
    ) -> list[DocumentSummary]:
        identity = require_role(request, "submitter", "reviewer")
        statement = (
            select(Submission, Document.created_at)
            .join(Document)
            .where(Document.workspace_id == identity.workspace_id)
        )
        if not scoped:
            invoice_versions = (
                select(DocumentTypeVersion.id)
                .join(DocumentType)
                .where(DocumentType.kind == "invoice")
            )
            statement = statement.where(
                or_(
                    Submission.type_version_id.is_(None),
                    Submission.type_version_id.in_(invoice_versions),
                )
            )
        if identity.role == "submitter":
            statement = statement.where(
                Submission.owner_account_id == identity.account_id
            )
        if status is not None:
            statement = statement.where(Submission.status == status)
        with Session(engine) as session:
            return [
                summary(row, created_at)
                for row, created_at in session.execute(
                    statement.order_by(Document.created_at.desc()).limit(100)
                )
            ]

    @router.post("/documents", status_code=202, max_body_size=MAX_UPLOAD_BODY_BYTES)
    def upload_document(
        request: Request,
        file: Annotated[list[UploadFile], File()],
        type_version_id: Annotated[UUID | None, Form()] = None,
    ) -> DocumentSummary:
        identity = require_role(
            request, "submitter", "reviewer", permission="can_submit"
        )
        if scoped and type_version_id is None:
            raise HTTPException(422, "Choose a document type.")
        if len(file) != 1:
            raise HTTPException(422, "Send one document per upload request.")
        upload = file[0]
        filename = Path((upload.filename or "").replace("\\", "/")).name
        contents = upload.file.read(MAX_UPLOAD_BYTES + 1)
        if len(contents) > MAX_UPLOAD_BYTES:
            raise HTTPException(413, "Choose a file no larger than 10 MiB.")
        allowed = (
            filename.lower().endswith(".pdf") and contents.startswith(b"%PDF-")
        ) or (
            filename.lower().endswith(".docx")
            and contents.startswith(
                (b"PK\x03\x04", b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1")
            )
        )
        if not allowed:
            raise HTTPException(415, "Choose a readable PDF or Word DOCX file.")
        document_id = uuid4()
        source = original_path(
            settings.data_dir,
            document_id,
            document_format(filename),
            workspace_id=identity.workspace_id,
        )
        try:
            write_private_file(source, contents)
        except OSError as exc:
            raise HTTPException(
                503, "Could not store the document. Try uploading again."
            ) from exc

        try:
            with Session(engine) as session, session.begin():
                type_query = select(DocumentType).where(
                    DocumentType.workspace_id == identity.workspace_id,
                    DocumentType.archived.is_(False),
                )
                if scoped:
                    type_query = type_query.join(DocumentTypeVersion).where(
                        DocumentTypeVersion.id == type_version_id
                    )
                else:
                    type_query = type_query.where(DocumentType.kind == "invoice")
                document_type = session.scalar(
                    type_query.with_for_update(of=DocumentType)
                )
                if document_type is None:
                    raise HTTPException(404, "This document type is unavailable.")
                version_id = session.scalar(
                    select(DocumentTypeVersion.id)
                    .where(DocumentTypeVersion.type_id == document_type.id)
                    .order_by(DocumentTypeVersion.version.desc())
                    .limit(1)
                )
                if version_id is None:
                    raise HTTPException(404, "This document type is unavailable.")
                if scoped and version_id != type_version_id:
                    raise HTTPException(
                        409,
                        "This type has a new version. Reload the upload page and select the current version.",
                    )
                document = Document(
                    id=document_id,
                    workspace_id=identity.workspace_id,
                    storage_key=source.relative_to(settings.data_dir).as_posix(),
                    sha256=hashlib.sha256(contents).hexdigest(),
                )
                session.add(document)
                session.flush()
                submission = Submission(
                    document_id=document_id,
                    owner=identity.role,
                    owner_account_id=identity.account_id,
                    filename=filename[:250],
                    status="queued",
                    attempts=1,
                    retryable=False,
                    type_version_id=version_id,
                )
                session.add(submission)
                audit(
                    session,
                    identity.workspace_id,
                    identity.account_id,
                    "document_uploaded",
                    document_id,
                )
                enqueue_invoice(queue, session.connection(), document, 1)
                return summary(submission, document.created_at)
        except Exception as exc:
            # A lost connection at commit can leave a valid row referencing the original.
            if not isinstance(exc, DBAPIError) or not exc.connection_invalidated:
                source.unlink(missing_ok=True)
            raise

    @router.get("/documents/{document_id}")
    def get_document(request: Request, document_id: UUID) -> DocumentDetail:
        identity = require_role(request)
        role = identity.role
        with Session(engine) as session:
            submission, document = authorized_submission(session, document_id, identity)
            member = require_membership(
                session, identity.account_id, identity.workspace_id
            )
            definition = submission_type(session, submission)
            if not scoped and definition and definition.kind == "custom":
                raise HTTPException(404, "This document is unavailable.")
            approval = (
                session.get(Approval, document_id) if member.can_read_records else None
            )
            can_review = role == "reviewer" and submission.status == "needs_review"
            record = (
                session.get(VerifiedDocument, document_id)
                if member.can_read_records and submission.status == "approved"
                else None
            )
            return DocumentDetail(
                **summary(submission, document.created_at).model_dump(),
                format=document_format(document.storage_key),
                suggestions=submission.suggestions if can_review else None,
                invoice=InvoiceRecord.model_validate(approval)
                if approval is not None
                else None,
                can_review=can_review,
                document_type=definition.model_dump(mode="json")
                if definition
                else None,
                revision=submission.attempts,
                extraction_notice=submission.extraction_notice if can_review else None,
                record=record.values if record else None,
                can_view_source=can_review
                or (member.can_read_records and submission.status == "approved"),
                duplicates=duplicate_candidates(
                    session, document, *suggested_identity(submission)
                )
                if can_review
                else [],
            )

    @router.get("/documents/{document_id}/source", response_class=FileResponse)
    def get_source(request: Request, document_id: UUID) -> FileResponse:
        identity = require_role(request, "reviewer", "records")
        with Session(engine) as session, session.begin():
            submission, document = authorized_submission(
                session, document_id, identity, source=True
            )
            format = document_format(document.storage_key)
            source = stored_original_path(
                settings.data_dir,
                document.id,
                document.workspace_id,
                document.storage_key,
            )
            if (
                submission.status not in {"needs_review", "approved"}
                or not source.is_file()
            ):
                raise HTTPException(404, "The original document is unavailable.")
            audit(
                session,
                identity.workspace_id,
                identity.account_id,
                "source_opened",
                document.id,
            )
            return FileResponse(
                source,
                media_type="application/pdf" if format == "pdf" else DOCX_MIME,
                filename=submission.filename,
                content_disposition_type="inline" if format == "pdf" else "attachment",
                headers={"X-Content-Type-Options": "nosniff"},
            )

    @router.post("/documents/{document_id}/retry", status_code=202)
    def retry_document(request: Request, document_id: UUID) -> DocumentSummary:
        identity = require_role(request, "submitter", "reviewer")
        with Session(engine) as session, session.begin():
            submission, document = authorized_submission(
                session, document_id, identity, lock=True
            )
            if submission.status not in {"queued", "processing"}:
                retry_failed = submission.status == "failed" and submission.retryable
                rerun_review = (
                    identity.role == "reviewer" and submission.status == "needs_review"
                )
                if not retry_failed and not rerun_review:
                    raise HTTPException(409, "This document cannot be retried.")
                submission.status = "queued"
                submission.error = None
                submission.retryable = False
                submission.attempts += 1
                enqueue_invoice(
                    queue, session.connection(), document, submission.attempts
                )
            return summary(submission, document.created_at)

    @router.post("/documents/{document_id}/approve")
    def approve_document(
        request: Request, document_id: UUID, approval_request: ApprovalRequest
    ) -> InvoiceRecord:
        identity = require_role(request, "reviewer")
        values = InvoiceValues.model_validate(
            approval_request.model_dump(exclude={"duplicate_ids", "due_date_absent"})
        )
        with Session(engine) as session, session.begin():
            submission, document = authorized_submission(
                session, document_id, identity, lock=True
            )
            definition = submission_type(session, submission)
            if definition and definition.kind == "custom":
                raise HTTPException(
                    409, "Verify this document using its published fields."
                )
            approval = session.get(Approval, document_id)
            if approval is not None:
                if InvoiceValues.model_validate(approval) != values:
                    raise HTTPException(
                        409,
                        "This invoice was already approved with different values. Reload it to see the record.",
                    )
                return InvoiceRecord.model_validate(approval)
            if (
                submission.status != "needs_review"
                or submission.suggestions is None
                or not submission.extractor_version
            ):
                raise HTTPException(409, "This document is not ready for approval.")

            candidates = duplicate_candidates(
                session,
                document,
                values.vendor,
                values.invoice_number,
                lock=True,
            )
            require_current_duplicates(candidates, approval_request.duplicate_ids)
            if (
                submission.suggestions["due_date"]["state"] in {"missing", "ambiguous"}
                and values.due_date is None
                and not approval_request.due_date_absent
            ):
                raise HTTPException(
                    422, "Enter the due date or confirm it is absent from the original."
                )
            if candidates:
                record_duplicate_decision(
                    submission, identity, "confirmed_distinct", candidates
                )

            approved_values = values.model_dump(mode="json")
            corrections = {
                key: {
                    "suggested": suggestion["value"],
                    "approved": approved_values[key],
                }
                for key, suggestion in submission.suggestions.items()
                if suggestion["value"] != approved_values[key]
                or suggestion["state"] in {"missing", "ambiguous"}
            }
            approval = Approval(
                document_id=document_id,
                vendor_id=resolve_vendor(session, identity.workspace_id, values.vendor),
                reviewer=identity.email,
                reviewer_account_id=identity.account_id,
                extractor_version=submission.extractor_version,
                corrections=corrections,
                **values.model_dump(),
            )
            session.add(approval)
            submission.status = "approved"
            audit(
                session,
                identity.workspace_id,
                identity.account_id,
                "invoice_approved",
                document_id,
            )
            session.flush()
            return InvoiceRecord.model_validate(approval)

    @router.post("/documents/{document_id}/dismiss-duplicate")
    def dismiss_duplicate(
        request: Request, document_id: UUID, decision: DuplicateDismissal
    ) -> DocumentSummary:
        identity = require_role(request, "reviewer")
        with Session(engine) as session, session.begin():
            submission, document = authorized_submission(
                session, document_id, identity, lock=True
            )
            if submission.status == "dismissed":
                return summary(submission, document.created_at)
            if submission.status != "needs_review":
                raise HTTPException(
                    409, "This document is not ready for a duplicate decision."
                )
            vendor, invoice_number = suggested_identity(submission)
            candidates = duplicate_candidates(
                session,
                document,
                decision.vendor or vendor,
                decision.invoice_number or invoice_number,
                lock=True,
            )
            require_current_duplicates(candidates, decision.duplicate_ids)
            if not candidates:
                raise HTTPException(
                    409,
                    "There are no matching invoices to dismiss this document against.",
                )
            record_duplicate_decision(submission, identity, "dismissed", candidates)
            submission.status = "dismissed"
            audit(
                session,
                identity.workspace_id,
                identity.account_id,
                "duplicate_dismissed",
                document_id,
            )
            return summary(submission, document.created_at)

    @router.get("/invoices")
    def list_invoices(
        request: Request,
        vendor: str = "",
        invoice_number: str = "",
        date_from: date | None = None,
        date_to: date | None = None,
    ) -> list[InvoiceRecord]:
        identity = require_role(
            request, "reviewer", "records", permission="can_read_records"
        )
        if date_from and date_to and date_from > date_to:
            raise HTTPException(422, "Choose an end date on or after the start date.")
        statement = (
            select(Approval)
            .join(Document, Document.id == Approval.document_id)
            .where(Document.workspace_id == identity.workspace_id)
        )
        if vendor.strip():
            search = " ".join(vendor.split())
            statement = statement.join(Vendor, Vendor.id == Approval.vendor_id).where(
                Vendor.workspace_id == identity.workspace_id,
                or_(
                    Vendor.name.icontains(search, autoescape=True),
                    Approval.vendor.icontains(vendor.strip(), autoescape=True),
                ),
            )
        if invoice_number.strip():
            statement = statement.where(
                Approval.invoice_number.icontains(
                    invoice_number.strip(), autoescape=True
                )
            )
        if date_from:
            statement = statement.where(Approval.invoice_date >= date_from)
        if date_to:
            statement = statement.where(Approval.invoice_date <= date_to)
        with Session(engine) as session:
            return [
                InvoiceRecord.model_validate(row)
                for row in session.scalars(
                    statement.order_by(
                        Approval.invoice_date.desc(), Approval.approved_at.desc()
                    ).limit(100)
                )
            ]

    if scoped:

        @router.post("/documents/{document_id}/verify")
        def verify(
            request: Request, document_id: UUID, payload: VerificationRequest
        ) -> dict:
            identity = require_role(request, "reviewer")
            with Session(engine) as session, session.begin():
                submission, document = authorized_submission(
                    session, document_id, identity, lock=True
                )
                definition = submission_type(session, submission)
                if (
                    definition is None
                    or definition.kind != "custom"
                    or submission.status != "needs_review"
                    or submission.attempts != payload.revision
                    or submission.suggestions is None
                ):
                    raise HTTPException(
                        409, "The document changed. Reopen it before verifying."
                    )
                if set(payload.values) != {field.key for field in definition.fields}:
                    raise HTTPException(
                        422, "Review each field defined for this document."
                    )
                values = {}
                for field in definition.fields:
                    raw = payload.values[field.key]
                    try:
                        if raw is None or not raw.strip():
                            if field.required or field.key not in payload.absent:
                                raise ValueError(
                                    "Enter a value or confirm the optional field is absent."
                                )
                            values[field.key] = None
                        else:
                            if field.key in payload.absent:
                                raise ValueError(
                                    "Clear the absent confirmation before supplying a value."
                                )
                            values[field.key] = typed_value(field, raw)
                    except ValueError as exc:
                        raise HTTPException(422, f"{field.label}: {exc}") from exc
                if not payload.absent <= values.keys():
                    raise HTTPException(422, "One or more fields are unavailable.")
                candidates = duplicate_candidates(
                    session, document, None, None, lock=True
                )
                require_current_duplicates(candidates, payload.duplicate_ids)
                if candidates:
                    record_duplicate_decision(
                        submission, identity, "confirmed_distinct", candidates
                    )
                corrections = {
                    key: {
                        "suggested": submission.suggestions.get(key, {}).get("value"),
                        "verified": value,
                    }
                    for key, value in values.items()
                    if submission.suggestions.get(key, {}).get("value") != value
                }
                record = VerifiedDocument(
                    document_id=document_id,
                    type_version_id=definition.version_id,
                    reviewer_account_id=identity.account_id,
                    extractor_version=submission.extractor_version,
                    values=values,
                    suggestions=submission.suggestions,
                    corrections=corrections,
                )
                session.add(record)
                submission.status = "approved"
                audit(
                    session,
                    identity.workspace_id,
                    identity.account_id,
                    "document_verified",
                    document.id,
                )
                session.flush()
                return {
                    "document_id": document_id,
                    "values": values,
                    "verified_at": record.verified_at,
                }

        @router.get("/records")
        def library(
            request: Request,
            q: Annotated[str, Query(max_length=150)] = "",
            type_id: UUID | None = None,
            page: Annotated[int, Query(ge=1, le=1000)] = 1,
        ) -> dict:
            identity = require_role(
                request, "reviewer", "records", permission="can_read_records"
            )
            statement = (
                select(VerifiedDocument, Submission.filename, DocumentTypeVersion.name)
                .join(
                    Submission, Submission.document_id == VerifiedDocument.document_id
                )
                .join(Document, Document.id == VerifiedDocument.document_id)
                .join(
                    DocumentTypeVersion,
                    DocumentTypeVersion.id == VerifiedDocument.type_version_id,
                )
                .where(Document.workspace_id == identity.workspace_id)
            )
            if type_id:
                statement = statement.where(DocumentTypeVersion.type_id == type_id)
            if q.strip():
                query = q.strip()
                statement = statement.where(
                    or_(
                        Submission.filename.icontains(query, autoescape=True),
                        DocumentTypeVersion.name.icontains(query, autoescape=True),
                        cast(VerifiedDocument.values, String).icontains(
                            query, autoescape=True
                        ),
                    )
                )
            with Session(engine) as session:
                rows = session.execute(
                    statement.order_by(
                        VerifiedDocument.verified_at.desc(),
                        VerifiedDocument.document_id,
                    )
                    .offset((page - 1) * 25)
                    .limit(26)
                ).all()
                return {
                    "items": [
                        {
                            "id": record.document_id,
                            "filename": filename,
                            "type_name": name,
                            "verified_at": record.verified_at,
                            "title": record.values.get("title") or filename,
                        }
                        for record, filename, name in rows[:25]
                    ],
                    "has_more": len(rows) > 25,
                }

    return router
