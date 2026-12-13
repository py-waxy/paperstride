from uuid import UUID

from fastapi import HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from invoice_app.contracts import (
    ApprovalRequest,
    DuplicateCandidate,
    DuplicateDismissal,
    Identity,
    InvoiceRecord,
    InvoiceValues,
)
from invoice_app.database import Approval, Document, Submission, VerifiedDocument
from invoice_app.review.audit import audit
from invoice_app.review.document_types import submission_type, typed_value
from invoice_app.review.duplicates import (
    duplicate_candidates,
    record_duplicate_decision,
)
from invoice_app.review.vendors import resolve_vendor


class VerificationRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    revision: int
    values: dict[str, str | None] = Field(max_length=20)
    absent: set[str] = Field(default_factory=set, max_length=20)
    duplicate_ids: list[UUID] = Field(default_factory=list, max_length=20)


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


def approve_invoice(
    session: Session,
    identity: Identity,
    submission: Submission,
    document: Document,
    approval_request: ApprovalRequest,
) -> InvoiceRecord:
    values = InvoiceValues.model_validate(
        approval_request.model_dump(exclude={"duplicate_ids", "due_date_absent"})
    )
    definition = submission_type(session, submission)
    if definition and definition.kind == "custom":
        raise HTTPException(409, "Verify this document using its published fields.")
    approval = session.get(Approval, document.id)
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
        document_id=document.id,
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
        document.id,
    )
    session.flush()
    return InvoiceRecord.model_validate(approval)


def dismiss_as_duplicate(
    session: Session,
    identity: Identity,
    submission: Submission,
    document: Document,
    decision: DuplicateDismissal,
) -> Submission:
    if submission.status == "dismissed":
        return submission
    if submission.status != "needs_review":
        raise HTTPException(409, "This document is not ready for a duplicate decision.")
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
        document.id,
    )
    return submission


def verify_custom(
    session: Session,
    identity: Identity,
    submission: Submission,
    document: Document,
    payload: VerificationRequest,
) -> dict:
    definition = submission_type(session, submission)
    if (
        definition is None
        or definition.kind != "custom"
        or submission.status != "needs_review"
        or submission.attempts != payload.revision
        or submission.suggestions is None
    ):
        raise HTTPException(409, "The document changed. Reopen it before verifying.")
    if set(payload.values) != {field.key for field in definition.fields}:
        raise HTTPException(422, "Review each field defined for this document.")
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
    candidates = duplicate_candidates(session, document, None, None, lock=True)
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
        document_id=document.id,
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
        "document_id": document.id,
        "values": values,
        "verified_at": record.verified_at,
    }
