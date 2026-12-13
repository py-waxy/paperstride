from datetime import UTC, datetime
from hashlib import sha256
from secrets import token_urlsafe

from fastapi import APIRouter, HTTPException, Request, Response
from sqlalchemy import Engine, delete, or_, select
from sqlalchemy.orm import Session

from invoice_app.api.dependencies import require_role
from invoice_app.auth import (
    SESSION_COOKIE,
    SESSION_LIFETIME,
    Credentials,
    account_identity,
    dummy_password_hash,
    password_hasher,
    session_token_hash,
)
from invoice_app.contracts import Identity
from invoice_app.database import (
    Account,
    LoginSession,
    Organization,
    Workspace,
    WorkspaceMembership,
)
from invoice_app.settings import Settings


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
