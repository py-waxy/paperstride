from datetime import UTC, datetime, timedelta
from hashlib import sha256
from secrets import token_urlsafe
from typing import Annotated
from uuid import UUID, uuid4

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import Engine, delete, select
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from invoice_app.auth import Email, authenticated_account, require_membership
from invoice_app.database import (
    Account,
    DocumentType,
    DocumentTypeVersion,
    Organization,
    OrganizationOwner,
    Workspace,
    WorkspaceEvent,
    WorkspaceInvitation,
    WorkspaceMembership,
)
from invoice_app.document_types import (
    DocumentTypeDetail,
    DocumentTypeInput,
    Name,
    Starter,
    publish_version,
    seed_type,
    type_detail,
)


class Permissions(BaseModel):
    model_config = ConfigDict(extra="forbid")

    can_submit: bool = False
    can_review: bool = False
    can_read_records: bool = False
    can_manage: bool = False


class WorkspaceCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    organization_id: UUID
    name: Name
    starter: Starter = "blank"
    permissions: Permissions


class WorkspaceView(BaseModel):
    id: UUID
    name: str
    organization_id: UUID
    organization_name: str
    permissions: Permissions
    can_manage_members: bool = False
    account_id: UUID


class OrganizationView(BaseModel):
    id: UUID
    name: str


class Directory(BaseModel):
    workspaces: list[WorkspaceView]
    organizations: list[OrganizationView]


class InvitationInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: Email
    permissions: Permissions


class InvitationToken(BaseModel):
    token: Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{43}$")]


class MemberView(BaseModel):
    account_id: UUID
    email: str
    permissions: Permissions


def permissions(member: WorkspaceMembership) -> Permissions:
    return Permissions.model_validate(member, from_attributes=True)


def workspace_view(
    workspace: Workspace,
    organization: Organization,
    member: WorkspaceMembership,
    *,
    can_manage_members: bool = False,
):
    return WorkspaceView(
        id=workspace.id,
        name=workspace.name,
        organization_id=organization.id,
        organization_name=organization.name,
        permissions=permissions(member),
        can_manage_members=can_manage_members and member.can_manage,
        account_id=member.account_id,
    )


def audit(
    session: Session, workspace_id: UUID, actor_id: UUID, action: str, target_id: UUID
) -> None:
    session.add(
        WorkspaceEvent(
            workspace_id=workspace_id,
            actor_id=actor_id,
            action=action,
            target_id=target_id,
        )
    )


def require_owner(session: Session, account_id: UUID, organization_id: UUID | None):
    if (
        organization_id is None
        or session.get(OrganizationOwner, (organization_id, account_id)) is None
    ):
        raise HTTPException(404, "This organization is unavailable.")


def workspaces_router(engine: Engine) -> APIRouter:
    router = APIRouter(prefix="/api/workspaces")

    def access(
        request: Request, session: Session, workspace_id: UUID, *, manage: bool = False
    ):
        account = authenticated_account(request, session)
        member = require_membership(session, account.id, workspace_id)
        if manage and not member.can_manage:
            raise HTTPException(403, "You cannot manage this workspace.")
        return account, member

    def member_owner(request: Request, session: Session, workspace_id: UUID):
        account, _ = access(request, session, workspace_id, manage=True)
        require_owner(
            session,
            account.id,
            session.get_one(Workspace, workspace_id).organization_id,
        )
        return account

    @router.get("")
    def list_workspaces(request: Request) -> Directory:
        with Session(engine) as session:
            account = authenticated_account(request, session)
            rows = session.execute(
                select(Workspace, Organization, WorkspaceMembership)
                .join(Organization, Organization.id == Workspace.organization_id)
                .join(
                    WorkspaceMembership,
                    WorkspaceMembership.workspace_id == Workspace.id,
                )
                .where(WorkspaceMembership.account_id == account.id)
                .order_by(Organization.name, Workspace.name, Workspace.id)
            )
            owned = session.scalars(
                select(Organization)
                .join(OrganizationOwner)
                .where(OrganizationOwner.account_id == account.id)
                .order_by(Organization.name)
            )
            return Directory(
                workspaces=[workspace_view(*row) for row in rows],
                organizations=[
                    OrganizationView(id=org.id, name=org.name) for org in owned
                ],
            )

    @router.post("", status_code=201)
    def create_workspace(
        request: Request, definition: WorkspaceCreate
    ) -> WorkspaceView:
        with Session(engine) as session, session.begin():
            account = authenticated_account(request, session)
            require_owner(session, account.id, definition.organization_id)
            organization = session.get_one(Organization, definition.organization_id)
            workspace = Workspace(
                id=uuid4(),
                slug=str(uuid4()),
                name=definition.name,
                organization_id=organization.id,
            )
            session.add(workspace)
            session.flush()
            member = WorkspaceMembership(
                workspace_id=workspace.id,
                account_id=account.id,
                **{**definition.permissions.model_dump(), "can_manage": True},
            )
            session.add(member)
            seed_type(session, workspace.id, definition.starter)
            audit(session, workspace.id, account.id, "workspace_created", workspace.id)
            return workspace_view(
                workspace, organization, member, can_manage_members=True
            )

    @router.post("/accept-invitation")
    def accept_invitation(request: Request, data: InvitationToken) -> WorkspaceView:
        with Session(engine) as session, session.begin():
            account = authenticated_account(request, session)
            invitation = session.get(
                WorkspaceInvitation,
                sha256(data.token.encode()).hexdigest(),
                with_for_update=True,
            )
            now = datetime.now(UTC)
            if (
                invitation is None
                or invitation.email != account.email
                or invitation.accepted_at is not None
                or invitation.expires_at <= now
            ):
                raise HTTPException(404, "This invitation is unavailable.")
            inserted = session.scalar(
                insert(WorkspaceMembership)
                .values(
                    account_id=account.id,
                    workspace_id=invitation.workspace_id,
                    **invitation.permissions,
                )
                .on_conflict_do_nothing()
                .returning(WorkspaceMembership.account_id)
            )
            if inserted is None:
                raise HTTPException(409, "You already belong to this workspace.")
            invitation.accepted_at = now
            workspace = session.get_one(Workspace, invitation.workspace_id)
            organization = session.get_one(Organization, workspace.organization_id)
            member = require_membership(session, account.id, workspace.id)
            audit(session, workspace.id, account.id, "invitation_accepted", account.id)
            return workspace_view(workspace, organization, member)

    @router.get("/{workspace_id}")
    def get_workspace(request: Request, workspace_id: UUID) -> WorkspaceView:
        with Session(engine) as session:
            account, member = access(request, session, workspace_id)
            workspace = session.get_one(Workspace, workspace_id)
            return workspace_view(
                workspace,
                session.get_one(Organization, workspace.organization_id),
                member,
                can_manage_members=session.get(
                    OrganizationOwner, (workspace.organization_id, account.id)
                )
                is not None,
            )

    @router.get("/{workspace_id}/members")
    def list_members(request: Request, workspace_id: UUID) -> list[MemberView]:
        with Session(engine) as session:
            member_owner(request, session, workspace_id)
            return [
                MemberView(
                    account_id=member.account_id,
                    email=email,
                    permissions=permissions(member),
                )
                for member, email in session.execute(
                    select(WorkspaceMembership, Account.email)
                    .join(Account)
                    .where(WorkspaceMembership.workspace_id == workspace_id)
                    .order_by(Account.email)
                )
            ]

    @router.post("/{workspace_id}/invitations", status_code=201)
    def invite(
        request: Request, workspace_id: UUID, data: InvitationInput
    ) -> InvitationToken:
        if not any(data.permissions.model_dump().values()):
            raise HTTPException(422, "Choose at least one workspace permission.")
        with Session(engine) as session, session.begin():
            account = member_owner(request, session, workspace_id)
            token = token_urlsafe(32)
            session.add(
                WorkspaceInvitation(
                    token_hash=sha256(token.encode()).hexdigest(),
                    workspace_id=workspace_id,
                    email=data.email,
                    permissions=data.permissions.model_dump(),
                    expires_at=datetime.now(UTC) + timedelta(days=2),
                )
            )
            audit(session, workspace_id, account.id, "invitation_created", workspace_id)
            return InvitationToken(token=token)

    @router.delete("/{workspace_id}/members/{account_id}", status_code=204)
    def revoke(request: Request, workspace_id: UUID, account_id: UUID) -> None:
        with Session(engine) as session, session.begin():
            actor = member_owner(request, session, workspace_id)
            if account_id == actor.id:
                raise HTTPException(409, "You cannot revoke your own membership.")
            removed = session.scalar(
                delete(WorkspaceMembership)
                .where(
                    WorkspaceMembership.workspace_id == workspace_id,
                    WorkspaceMembership.account_id == account_id,
                )
                .returning(WorkspaceMembership.account_id)
            )
            if removed is None:
                raise HTTPException(404, "This membership is unavailable.")
            invitation_account = session.get_one(Account, account_id)
            session.execute(
                delete(WorkspaceInvitation).where(
                    WorkspaceInvitation.workspace_id == workspace_id,
                    WorkspaceInvitation.email == invitation_account.email,
                    WorkspaceInvitation.accepted_at.is_(None),
                )
            )
            audit(session, workspace_id, actor.id, "membership_revoked", account_id)

    @router.get("/{workspace_id}/types")
    def list_types(request: Request, workspace_id: UUID) -> list[DocumentTypeDetail]:
        with Session(engine) as session:
            _, member = access(request, session, workspace_id)
            newest = (
                select(DocumentTypeVersion.id)
                .where(DocumentTypeVersion.type_id == DocumentType.id)
                .order_by(DocumentTypeVersion.version.desc())
                .limit(1)
                .correlate(DocumentType)
                .scalar_subquery()
            )
            query = (
                select(DocumentType, DocumentTypeVersion)
                .join(DocumentTypeVersion, DocumentTypeVersion.id == newest)
                .where(DocumentType.workspace_id == workspace_id)
                .order_by(DocumentTypeVersion.name)
            )
            if not member.can_manage:
                query = query.where(DocumentType.archived.is_(False))
            return [type_detail(*row) for row in session.execute(query)]

    @router.post("/{workspace_id}/types", status_code=201)
    def create_type(
        request: Request, workspace_id: UUID, definition: DocumentTypeInput
    ) -> DocumentTypeDetail:
        with Session(engine) as session, session.begin():
            account, _ = access(request, session, workspace_id, manage=True)
            kind = DocumentType(workspace_id=workspace_id, kind="custom")
            session.add(kind)
            session.flush()
            audit(session, workspace_id, account.id, "type_published", kind.id)
            return publish_version(session, kind, definition)

    def editable_type(
        session: Session, workspace_id: UUID, type_id: UUID
    ) -> DocumentType:
        kind = session.scalar(
            select(DocumentType)
            .where(
                DocumentType.workspace_id == workspace_id, DocumentType.id == type_id
            )
            .with_for_update()
        )
        if kind is None:
            raise HTTPException(404, "This document type is unavailable.")
        if kind.kind == "invoice" or kind.archived:
            raise HTTPException(
                409, "Only active custom document types can be changed."
            )
        return kind

    @router.post("/{workspace_id}/types/{type_id}/versions", status_code=201)
    def revise_type(
        request: Request,
        workspace_id: UUID,
        type_id: UUID,
        definition: DocumentTypeInput,
    ) -> DocumentTypeDetail:
        with Session(engine) as session, session.begin():
            account, _ = access(request, session, workspace_id, manage=True)
            kind = editable_type(session, workspace_id, type_id)
            audit(session, workspace_id, account.id, "type_published", kind.id)
            return publish_version(session, kind, definition)

    @router.post("/{workspace_id}/types/{type_id}/archive", status_code=204)
    def archive_type(request: Request, workspace_id: UUID, type_id: UUID) -> None:
        with Session(engine) as session, session.begin():
            account, _ = access(request, session, workspace_id, manage=True)
            kind = editable_type(session, workspace_id, type_id)
            kind.archived = True
            audit(session, workspace_id, account.id, "type_archived", kind.id)

    return router
