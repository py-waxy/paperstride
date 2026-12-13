from datetime import UTC, datetime, timedelta
from hashlib import sha256
from secrets import token_urlsafe
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Request, Response
from pwdlib import PasswordHash
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    SecretStr,
    StringConstraints,
    TypeAdapter,
)
from sqlalchemy import Engine, delete, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.orm import Session

from invoice_app.contracts import Identity, Role
from invoice_app.database import (
    Account,
    DocumentType,
    DocumentTypeVersion,
    LoginSession,
    Organization,
    Workspace,
    WorkspaceMembership,
)
from invoice_app.settings import Settings

SESSION_COOKIE = "invoice_session"
SESSION_LIFETIME = timedelta(hours=8)
Email = Annotated[
    str,
    StringConstraints(
        strip_whitespace=True,
        to_lower=True,
        max_length=254,
        pattern=r"^[^\s@]+@[^\s@]+\.[^\s@]+$",
    ),
]
Password = Annotated[SecretStr, Field(min_length=1, max_length=128)]
password_hasher = PasswordHash.recommended()
dummy_password_hash = password_hasher.hash(token_urlsafe(32))


class Credentials(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: Email
    password: Password


def create_account(
    session: Session,
    email: str,
    password: str,
    role: Role,
    workspace_slug: str,
    *,
    provision_membership: bool = True,
) -> UUID:
    email = TypeAdapter(Email).validate_python(email)
    if not 15 <= len(password) <= 128:
        raise ValueError("Choose a password between 15 and 128 characters.")
    workspace = session.scalar(
        select(Workspace).where(Workspace.slug == workspace_slug).with_for_update()
    )
    if workspace is None:
        raise ValueError("The workspace does not exist.")
    if workspace.organization_id is None:
        organization = Organization(name=workspace.name)
        session.add(organization)
        session.flush()
        workspace.organization_id = organization.id
    account_id = session.scalar(
        insert(Account)
        .values(
            email=email,
            password_hash=password_hasher.hash(password),
            role=role,
            workspace_id=workspace.id,
        )
        .on_conflict_do_nothing(index_elements=[Account.email])
        .returning(Account.id)
    )
    if account_id is None:
        raise ValueError("An account already uses that email address.")
    if not provision_membership:
        return account_id
    session.add(
        WorkspaceMembership(
            account_id=account_id,
            workspace_id=workspace.id,
            can_submit=role != "records",
            can_review=role == "reviewer",
            can_read_records=role != "submitter",
            can_manage=False,
        )
    )
    invoice_type = session.scalar(
        select(DocumentType).where(
            DocumentType.workspace_id == workspace.id,
            DocumentType.kind == "invoice",
        )
    )
    if invoice_type is None:
        invoice_type = DocumentType(workspace_id=workspace.id, kind="invoice")
        session.add(invoice_type)
        session.flush()
        session.add(
            DocumentTypeVersion(
                type_id=invoice_type.id, version=1, name="Invoice", fields=[]
            )
        )
    return account_id


def set_workspace_administrator(
    session: Session, email: str, workspace_slug: str, *, enabled: bool
) -> None:
    email = TypeAdapter(Email).validate_python(email)
    account_id = session.scalar(
        update(Account)
        .where(
            Account.email == email,
            Account.workspace_id
            == select(Workspace.id)
            .where(Workspace.slug == workspace_slug)
            .scalar_subquery(),
        )
        .values(is_administrator=enabled)
        .returning(Account.id)
    )
    if account_id is None:
        raise ValueError("The account does not belong to that workspace.")
    membership = session.scalar(
        select(WorkspaceMembership)
        .join(Workspace)
        .where(
            WorkspaceMembership.account_id == account_id,
            Workspace.slug == workspace_slug,
        )
    )
    if membership is None:
        raise ValueError("The account does not have an active workspace membership.")
    membership.can_manage = enabled


def session_token_hash(request: Request) -> str | None:
    token = request.cookies.get(SESSION_COOKIE)
    return sha256(token.encode()).hexdigest() if token and len(token) == 43 else None


def account_identity(account: Account, workspace_name: str) -> Identity:
    return Identity(
        account_id=account.id,
        email=account.email,
        role=account.role,
        is_administrator=account.is_administrator,
        workspace_id=account.workspace_id,
        workspace_name=workspace_name,
    )


def authenticated_account(request: Request, session: Session) -> Account:
    token_hash = session_token_hash(request)
    if token_hash:
        account = session.scalar(
            select(Account)
            .join(LoginSession)
            .where(
                LoginSession.token_hash == token_hash,
                LoginSession.expires_at > datetime.now(UTC),
            )
        )
        if account is not None:
            return account
    raise HTTPException(401, "Sign in to continue.")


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


def session_routes(settings: Settings, engine: Engine) -> APIRouter:
    router = APIRouter(prefix="/api/session")

    @router.get("")
    def get_session(request: Request) -> Identity:
        return require_role(request)

    @router.post("", max_body_size=4096)
    def sign_in(
        request: Request, response: Response, credentials: Credentials
    ) -> Identity:
        with Session(engine) as session, session.begin():
            row = session.execute(
                select(Account, Organization.name)
                .join(Workspace, Workspace.id == Account.workspace_id)
                .outerjoin(Organization, Organization.id == Workspace.organization_id)
                .where(Account.email == credentials.email)
            ).one_or_none()
            # Verify a hash even for unknown addresses to avoid a fast account-existence check.
            expected = row[0].password_hash if row else dummy_password_hash
            if (
                not password_hasher.verify(
                    credentials.password.get_secret_value(), expected
                )
                or row is None
            ):
                raise HTTPException(401, "The email or password is incorrect.")
            account, name = row
            now = datetime.now(UTC)
            session.execute(
                delete(LoginSession).where(
                    or_(
                        LoginSession.expires_at <= now,
                        LoginSession.token_hash == session_token_hash(request),
                    )
                )
            )
            token = token_urlsafe(32)
            session.add(
                LoginSession(
                    token_hash=sha256(token.encode()).hexdigest(),
                    account_id=account.id,
                    expires_at=now + SESSION_LIFETIME,
                )
            )
            identity = account_identity(
                account, name or session.get_one(Workspace, account.workspace_id).name
            )
            identity.has_default_membership = (
                session.get(WorkspaceMembership, (account.id, account.workspace_id))
                is not None
            )
        response.set_cookie(
            SESSION_COOKIE,
            token,
            httponly=True,
            secure=settings.secure_cookies,
            samesite="lax",
            max_age=int(SESSION_LIFETIME.total_seconds()),
        )
        return identity

    @router.delete("", status_code=204)
    def sign_out(request: Request) -> Response:
        token_hash = session_token_hash(request)
        if token_hash:
            with Session(engine) as session, session.begin():
                session.execute(
                    delete(LoginSession).where(LoginSession.token_hash == token_hash)
                )
        response = Response(status_code=204)
        response.delete_cookie(
            SESSION_COOKIE, secure=settings.secure_cookies, httponly=True
        )
        return response

    return router
