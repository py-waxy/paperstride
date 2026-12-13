from datetime import date, datetime
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    Engine,
    ForeignKey,
    Index,
    UniqueConstraint,
    create_engine,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.engine import make_url
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from invoice_app.contracts import Role


class Base(DeclarativeBase):
    pass


class Organization(Base):
    __tablename__ = "organizations"

    id: Mapped[UUID] = mapped_column(
        primary_key=True, server_default=text("gen_random_uuid()")
    )
    name: Mapped[str]


class Workspace(Base):
    __tablename__ = "workspaces"

    id: Mapped[UUID] = mapped_column(
        primary_key=True, server_default=text("gen_random_uuid()")
    )
    slug: Mapped[str] = mapped_column(unique=True)
    name: Mapped[str]
    organization_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("organizations.id"), index=True
    )


class OrganizationOwner(Base):
    __tablename__ = "organization_owners"

    organization_id: Mapped[UUID] = mapped_column(
        ForeignKey("organizations.id"), primary_key=True
    )
    account_id: Mapped[UUID] = mapped_column(
        ForeignKey("accounts.id", ondelete="CASCADE"), primary_key=True
    )


class WorkspaceMembership(Base):
    __tablename__ = "workspace_memberships"

    account_id: Mapped[UUID] = mapped_column(
        ForeignKey("accounts.id", ondelete="CASCADE"), primary_key=True
    )
    workspace_id: Mapped[UUID] = mapped_column(
        ForeignKey("workspaces.id"), primary_key=True
    )
    can_submit: Mapped[bool]
    can_review: Mapped[bool]
    can_read_records: Mapped[bool]
    can_manage: Mapped[bool]


class WorkspaceEvent(Base):
    __tablename__ = "workspace_events"

    id: Mapped[UUID] = mapped_column(
        primary_key=True, server_default=text("gen_random_uuid()")
    )
    workspace_id: Mapped[UUID] = mapped_column(ForeignKey("workspaces.id"), index=True)
    actor_id: Mapped[UUID] = mapped_column(ForeignKey("accounts.id"))
    action: Mapped[str]
    target_id: Mapped[UUID]
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class WorkspaceInvitation(Base):
    __tablename__ = "workspace_invitations"

    token_hash: Mapped[str] = mapped_column(primary_key=True)
    workspace_id: Mapped[UUID] = mapped_column(ForeignKey("workspaces.id"), index=True)
    email: Mapped[str]
    permissions: Mapped[dict] = mapped_column(JSONB)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    accepted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class DocumentType(Base):
    __tablename__ = "document_types"

    id: Mapped[UUID] = mapped_column(
        primary_key=True, server_default=text("gen_random_uuid()")
    )
    workspace_id: Mapped[UUID] = mapped_column(ForeignKey("workspaces.id"), index=True)
    kind: Mapped[str]
    archived: Mapped[bool] = mapped_column(server_default=text("false"))


class DocumentTypeVersion(Base):
    __tablename__ = "document_type_versions"
    __table_args__ = (UniqueConstraint("type_id", "version"),)

    id: Mapped[UUID] = mapped_column(
        primary_key=True, server_default=text("gen_random_uuid()")
    )
    type_id: Mapped[UUID] = mapped_column(ForeignKey("document_types.id"))
    version: Mapped[int]
    name: Mapped[str]
    fields: Mapped[list] = mapped_column(JSONB)


class Account(Base):
    __tablename__ = "accounts"
    __table_args__ = (
        CheckConstraint(
            "role IN ('submitter', 'reviewer', 'records')", name="ck_accounts_role"
        ),
    )

    id: Mapped[UUID] = mapped_column(
        primary_key=True, server_default=text("gen_random_uuid()")
    )
    workspace_id: Mapped[UUID] = mapped_column(ForeignKey("workspaces.id"))
    email: Mapped[str] = mapped_column(unique=True)
    password_hash: Mapped[str]
    role: Mapped[Role] = mapped_column()
    is_administrator: Mapped[bool] = mapped_column(server_default=text("false"))


class LoginSession(Base):
    __tablename__ = "login_sessions"

    token_hash: Mapped[str] = mapped_column(primary_key=True)
    account_id: Mapped[UUID] = mapped_column(
        ForeignKey("accounts.id", ondelete="CASCADE")
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)


class Document(Base):
    __tablename__ = "documents"

    id: Mapped[UUID] = mapped_column(primary_key=True)
    workspace_id: Mapped[UUID] = mapped_column(ForeignKey("workspaces.id"), index=True)
    storage_key: Mapped[str] = mapped_column(unique=True)
    sha256: Mapped[str | None] = mapped_column(index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Submission(Base):
    __tablename__ = "submissions"

    document_id: Mapped[UUID] = mapped_column(
        ForeignKey("documents.id"), primary_key=True
    )
    owner: Mapped[str]
    owner_account_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("accounts.id", ondelete="SET NULL")
    )
    filename: Mapped[str]
    status: Mapped[str]
    attempts: Mapped[int]
    suggestions: Mapped[dict | None] = mapped_column(JSONB)
    extractor_version: Mapped[str | None]
    error: Mapped[str | None]
    retryable: Mapped[bool]
    duplicate_decision: Mapped[dict | None] = mapped_column(JSONB)
    type_version_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("document_type_versions.id")
    )
    extraction_notice: Mapped[str | None]


class VerifiedDocument(Base):
    __tablename__ = "verified_documents"

    document_id: Mapped[UUID] = mapped_column(
        ForeignKey("submissions.document_id"), primary_key=True
    )
    type_version_id: Mapped[UUID] = mapped_column(
        ForeignKey("document_type_versions.id")
    )
    reviewer_account_id: Mapped[UUID] = mapped_column(ForeignKey("accounts.id"))
    verified_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    extractor_version: Mapped[str]
    values: Mapped[dict] = mapped_column(JSONB)
    suggestions: Mapped[dict] = mapped_column(JSONB)
    corrections: Mapped[dict] = mapped_column(JSONB)


class Vendor(Base):
    __tablename__ = "vendors"
    __table_args__ = (
        UniqueConstraint(
            "workspace_id", "name_key", name="uq_vendors_workspace_name_key"
        ),
    )

    id: Mapped[UUID] = mapped_column(
        primary_key=True, server_default=text("gen_random_uuid()")
    )
    name: Mapped[str]
    name_key: Mapped[str]
    workspace_id: Mapped[UUID] = mapped_column(ForeignKey("workspaces.id"))


class Approval(Base):
    __tablename__ = "approvals"
    __table_args__ = (
        Index("ix_approvals_vendor_invoice", "vendor_id", "invoice_number"),
    )

    document_id: Mapped[UUID] = mapped_column(
        ForeignKey("submissions.document_id"), primary_key=True
    )
    vendor: Mapped[str]
    vendor_id: Mapped[UUID] = mapped_column(ForeignKey("vendors.id"), index=True)
    invoice_number: Mapped[str]
    invoice_date: Mapped[date]
    due_date: Mapped[date | None]
    currency: Mapped[str]
    invoice_total: Mapped[str]
    reviewer: Mapped[str]
    reviewer_account_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("accounts.id", ondelete="SET NULL")
    )
    approved_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    extractor_version: Mapped[str]
    corrections: Mapped[dict] = mapped_column(JSONB)


def database_engine(database_url: str) -> Engine:
    url = make_url(database_url).set(drivername="postgresql+psycopg")
    return create_engine(
        url,
        connect_args={"connect_timeout": 2},
        pool_pre_ping=True,
        pool_timeout=2,
        hide_parameters=True,
    )
