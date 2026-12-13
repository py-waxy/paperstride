from uuid import UUID

from sqlalchemy import ColumnElement, func, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from invoice_app.database import Vendor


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
