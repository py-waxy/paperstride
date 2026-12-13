from datetime import UTC, datetime, timedelta
from hashlib import sha256
from secrets import token_urlsafe
from typing import Annotated
from uuid import UUID

from fastapi import HTTPException, Request
from pwdlib import PasswordHash
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    SecretStr,
    StringConstraints,
    TypeAdapter,
)
from sqlalchemy import select, update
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
