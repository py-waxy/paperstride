from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Literal

from fastapi import FastAPI, Request, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from invoice_app.auth import session_routes
from invoice_app.database import database_engine
from invoice_app.extraction import MAX_UPLOAD_BODY_BYTES
from invoice_app.settings import Settings
from invoice_app.vendors import vendor_routes
from invoice_app.workflow import workflow_routes
from invoice_app.workspaces import workspaces_router


class Health(BaseModel):
    status: Literal["ok", "unavailable"]


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings.from_env()
    engine = database_engine(settings.database_url)

    @asynccontextmanager
    async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
        try:
            yield
        finally:
            engine.dispose()

    app = FastAPI(title="Invoice workspace API", lifespan=lifespan)
    app.state.engine = engine
    app.include_router(session_routes(settings, engine))
    app.include_router(workflow_routes(settings, engine))
    app.include_router(vendor_routes(engine))
    app.include_router(workspaces_router(engine))
    app.include_router(workflow_routes(settings, engine, scoped=True))
    app.include_router(vendor_routes(engine, scoped=True))

    @app.middleware("http")
    async def protect_api(request: Request, call_next):
        if not request.url.path.startswith("/api/"):
            return await call_next(request)
        length = request.headers.get("content-length", "0")
        if (
            request.method in {"POST", "PUT", "PATCH", "DELETE"}
            and request.headers.get("origin") not in settings.ui_origins
        ):
            response = JSONResponse(
                {"detail": "Open the local workspace to make this change."},
                status_code=403,
            )
        elif (
            request.method == "POST"
            and request.url.path.endswith("/documents")
            and length.isascii()
            and length.isdecimal()
            and int(length) > MAX_UPLOAD_BODY_BYTES
        ):
            response = JSONResponse(
                {"detail": "Choose a file no larger than 10 MiB."},
                status_code=413,
            )
        else:
            response = await call_next(request)
        response.headers["Cache-Control"] = (
            "no-store" if request.url.path == "/api/health" else "private, no-store"
        )
        return response

    @app.get("/api/health", responses={503: {"model": Health}})
    def health(response: Response) -> Health:
        try:
            with engine.connect() as connection:
                connection.execute(text("SELECT 1"))
        except SQLAlchemyError:
            response.status_code = 503
            return Health(status="unavailable")
        return Health(status="ok")

    return app


app = create_app()
