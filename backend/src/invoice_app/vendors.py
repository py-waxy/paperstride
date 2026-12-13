from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy import ColumnElement, Engine, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from invoice_app.auth import require_role, workspace_path
from invoice_app.contracts import InvoiceRecord, VendorDetail, VendorRecord
from invoice_app.database import Approval, Document, Vendor


def canonical_vendor_key(name: str) -> ColumnElement[str]:
    return func.lower(func.compact_vendor_name(name))


def resolve_vendor(session: Session, workspace_id: UUID, approved_name: str) -> UUID:
    name = func.compact_vendor_name(approved_name)
    key = canonical_vendor_key(approved_name)
    created_id = session.scalar(
        insert(Vendor)
        .values(name=name, name_key=key, workspace_id=workspace_id)
        .on_conflict_do_nothing(constraint="uq_vendors_workspace_name_key")
        .returning(Vendor.id)
    )
    if created_id is not None:
        return created_id
    return session.execute(
        select(Vendor.id).where(
            Vendor.workspace_id == workspace_id, Vendor.name_key == key
        )
    ).scalar_one()


def vendor_routes(engine: Engine, *, scoped: bool = False) -> APIRouter:
    router = APIRouter(
        prefix="/api/workspaces/{workspace_id}/vendors" if scoped else "/api/vendors",
        dependencies=[Depends(workspace_path)] if scoped else None,
    )

    @router.get("")
    def list_vendors(request: Request, q: str = "") -> list[VendorRecord]:
        identity = require_role(
            request, "reviewer", "records", permission="can_read_records"
        )
        statement = (
            select(
                Vendor.id,
                Vendor.name,
                func.count(Approval.document_id),
                func.max(Approval.invoice_date),
            )
            .join(Approval)
            .join(Document, Document.id == Approval.document_id)
            .where(
                Vendor.workspace_id == identity.workspace_id,
                Document.workspace_id == identity.workspace_id,
            )
            .group_by(Vendor.id)
            .order_by(Vendor.name_key)
        )
        if q.strip():
            statement = statement.where(
                Vendor.name.icontains(" ".join(q.split()), autoescape=True)
            )
        with Session(engine) as session:
            return [
                VendorRecord(
                    id=vendor_id,
                    name=name,
                    invoice_count=count,
                    latest_invoice_date=latest,
                )
                for vendor_id, name, count, latest in session.execute(statement)
            ]

    @router.get("/{vendor_id}")
    def read_vendor(request: Request, vendor_id: UUID) -> VendorDetail:
        identity = require_role(
            request, "reviewer", "records", permission="can_read_records"
        )
        with Session(engine) as session:
            vendor = session.scalar(
                select(Vendor).where(
                    Vendor.id == vendor_id, Vendor.workspace_id == identity.workspace_id
                )
            )
            if vendor is None:
                raise HTTPException(404, "This vendor is unavailable.")
            invoices = [
                InvoiceRecord.model_validate(row)
                for row in session.scalars(
                    select(Approval)
                    .join(Document, Document.id == Approval.document_id)
                    .where(
                        Approval.vendor_id == vendor_id,
                        Document.workspace_id == identity.workspace_id,
                    )
                    .order_by(Approval.invoice_date.desc(), Approval.approved_at.desc())
                )
            ]
            return VendorDetail(
                id=vendor.id,
                name=vendor.name,
                invoices=invoices,
                invoice_count=len(invoices),
                latest_invoice_date=invoices[0].invoice_date if invoices else None,
            )

    return router
