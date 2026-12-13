from datetime import date, datetime
from typing import Annotated, Any, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints

Role = Literal["submitter", "reviewer", "records"]
VendorName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
]
InvoiceNumber = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
]
DocumentFormat = Literal["pdf", "docx"]
DocumentStatus = Literal[
    "queued", "processing", "needs_review", "failed", "approved", "dismissed"
]
InvoiceField = Literal[
    "vendor", "invoice_number", "invoice_date", "due_date", "currency", "invoice_total"
]


class Identity(BaseModel):
    account_id: UUID
    email: str
    role: Role
    is_administrator: bool
    workspace_id: UUID
    workspace_name: str
    has_default_membership: bool = True


class Suggestion(BaseModel):
    state: Literal["suggested", "missing", "ambiguous", "absent"]
    value: str | None = None
    raw: str | None = None
    page: int | None = None
    box: tuple[float, float, float, float] | None = None
    location: str | None = None


class DocumentSummary(BaseModel):
    id: UUID
    filename: str
    created_at: datetime
    status: DocumentStatus
    error: str | None
    can_retry: bool


class InvoiceValues(BaseModel):
    model_config = ConfigDict(extra="forbid", from_attributes=True)

    vendor: VendorName
    invoice_number: InvoiceNumber
    invoice_date: date
    due_date: date | None = None
    currency: Annotated[str, Field(pattern=r"^[A-Z]{3}$")]
    invoice_total: Annotated[str, Field(pattern=r"^-?[0-9]{1,14}(\.[0-9]{1,4})?$")]


class InvoiceRecord(InvoiceValues):
    document_id: UUID
    vendor_id: UUID
    approved_at: datetime


class DuplicateCandidate(BaseModel):
    document_id: UUID
    filename: str
    reason: Literal["identical_file", "vendor_and_number"]
    approved: bool


class DuplicateDecision(BaseModel):
    model_config = ConfigDict(extra="forbid")

    duplicate_ids: list[UUID] = Field(default_factory=list, max_length=20)


class ApprovalRequest(InvoiceValues, DuplicateDecision):
    due_date_absent: bool = False


class DuplicateDismissal(DuplicateDecision):
    vendor: VendorName | None = None
    invoice_number: InvoiceNumber | None = None


class VendorRecord(BaseModel):
    id: UUID
    name: str
    invoice_count: int
    latest_invoice_date: date | None


class VendorDetail(VendorRecord):
    invoices: list[InvoiceRecord]


class DocumentDetail(DocumentSummary):
    format: DocumentFormat
    suggestions: dict[str, Suggestion] | None = None
    invoice: InvoiceRecord | None = None
    can_review: bool = False
    can_view_source: bool = False
    duplicates: list[DuplicateCandidate] = Field(default_factory=list)
    document_type: dict[str, Any] | None = None
    revision: int = 1
    extraction_notice: str | None = None
    record: dict[str, str | None] | None = None
