from uuid import UUID

from fastapi import HTTPException, Request
from sqlalchemy.orm import Session

from invoice_app.auth import authenticated_account
from invoice_app.contracts import Identity, Role
from invoice_app.database import Organization, Workspace, WorkspaceMembership


def require_membership(
    session: Session, account_id: UUID, workspace_id: UUID
) -> WorkspaceMembership:
    member = session.get(WorkspaceMembership, (account_id, workspace_id))
    if member is None:
        raise HTTPException(404, "This workspace is unavailable.")
    return member


def workspace_path(workspace_id: UUID) -> UUID:
    """Declare the workspace path parameter for scoped API routers."""
    return workspace_id


def require_role(
    request: Request, *allowed: Role, permission: str | None = None
) -> Identity:
    with Session(request.app.state.engine) as session:
        account = authenticated_account(request, session)
        scope = request.path_params.get("workspace_id")
        try:
            workspace_id = UUID(str(scope)) if scope else account.workspace_id
        except ValueError as exc:
            raise HTTPException(404, "This workspace is unavailable.") from exc
        member = require_membership(session, account.id, workspace_id)
        workspace = session.get_one(Workspace, workspace_id)
        if permission and not getattr(member, permission):
            raise HTTPException(403, "Your account does not have access.")
        role: Role
        if member.can_review and (not allowed or "reviewer" in allowed):
            role = "reviewer"
        elif member.can_read_records and (not allowed or "records" in allowed):
            role = "records"
        elif member.can_submit and (not allowed or "submitter" in allowed):
            role = "submitter"
        else:
            raise HTTPException(403, "Your account does not have document access.")
        org = (
            session.get(Organization, workspace.organization_id)
            if not scope and workspace.organization_id
            else None
        )
        return Identity(
            account_id=account.id,
            email=account.email,
            role=role,
            is_administrator=member.can_manage,
            workspace_id=workspace.id,
            workspace_name=org.name if org else workspace.name,
        )
