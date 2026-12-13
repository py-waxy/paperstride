import asyncio
import logging
from contextlib import suppress
from uuid import UUID

from procrastinate import App, PsycopgConnector
from procrastinate.exceptions import ConnectorException
from psycopg import AsyncConnection, Error
from sqlalchemy import Connection, Engine, text
from sqlalchemy.exc import DataError
from sqlalchemy.orm import Session

from invoice_app.custom_extraction import extract_custom
from invoice_app.database import (
    Document,
    DocumentType,
    DocumentTypeVersion,
    Submission,
    database_engine,
)
from invoice_app.document_types import FieldDefinition
from invoice_app.extraction import EXTRACTOR_VERSION, extract_invoice
from invoice_app.ocr import RejectedDocument
from invoice_app.settings import Settings
from invoice_app.storage import stored_original_path

INVOICE_QUEUE = "invoices"
INVOICE_TASK = "invoice_app.extract_invoice"
logger = logging.getLogger(__name__)


def create_queue(settings: Settings) -> App:
    queue = App(
        connector=PsycopgConnector(
            conninfo=settings.database_url,
            kwargs={"options": "-c search_path=invoice_queue"},
            min_size=1,
            max_size=4,
            timeout=5,
        )
    )

    @queue.task(name=INVOICE_TASK, queue=INVOICE_QUEUE)
    def process_invoice(
        document_id: str, attempt: int, workspace_id: str | None = None
    ) -> None:
        extract_submission(
            settings,
            UUID(document_id),
            attempt,
            workspace_id=UUID(workspace_id) if workspace_id else None,
        )

    return queue


def enqueue_invoice(
    queue: App, connection: Connection, document: Document, attempt: int
) -> None:
    # Deferral and the submission update commit together in PostgreSQL.
    connection.execute(text("SET LOCAL search_path TO invoice_queue, public"))
    key = f"invoice:{document.id}"
    queue.configure_task(
        INVOICE_TASK,
        lock=key,
        queueing_lock=key,
        connection=connection.connection.driver_connection,
    ).defer(
        document_id=str(document.id),
        attempt=attempt,
        workspace_id=str(document.workspace_id),
    )


def extract_submission(
    settings: Settings,
    document_id: UUID,
    attempt: int,
    *,
    workspace_id: UUID | None = None,
) -> None:
    engine = database_engine(settings.database_url)
    try:
        with Session(engine) as session, session.begin():
            submission = session.get(Submission, document_id, with_for_update=True)
            if (
                submission is None
                or submission.attempts != attempt
                or submission.status not in {"queued", "processing"}
            ):
                return
            document = session.get_one(Document, document_id)
            storage_key = document.storage_key
            document_workspace_id = document.workspace_id
            # Jobs queued before workspace isolation carry a document ID and a legacy storage key.
            if workspace_id is None:
                if "/" in storage_key:
                    return
            elif workspace_id != document_workspace_id:
                return
            submission.status = "processing"
            version = (
                session.get(DocumentTypeVersion, submission.type_version_id)
                if submission.type_version_id
                else None
            )
            fields = None
            if (
                version
                and session.get_one(DocumentType, version.type_id).kind == "custom"
            ):
                fields = [
                    FieldDefinition.model_validate(field) for field in version.fields
                ]

        suggestions = None
        error = None
        retryable = False
        notice = None
        extractor_version = EXTRACTOR_VERSION
        try:
            source = stored_original_path(
                settings.data_dir, document_id, document_workspace_id, storage_key
            )
            if fields is None:
                extracted = extract_invoice(source)
            else:
                extracted, notice, extractor_version = extract_custom(
                    source, fields, settings.local_model_url, settings.local_model
                )
            suggestions = {
                key: value.model_dump(mode="json") for key, value in extracted.items()
            }
        except RejectedDocument as exc:
            error = str(exc)
        except Exception as exc:  # noqa: BLE001 - persist a safe failure state for any parser error.
            logger.warning("Invoice extraction failed with %s", type(exc).__name__)
            error = "Processing could not finish. Try again."
            retryable = True

        try:
            finish_extraction(
                engine,
                document_id,
                attempt,
                suggestions,
                error,
                retryable,
                extractor_version=extractor_version,
                notice=notice,
            )
        except DataError as exc:
            logger.warning(
                "Could not save invoice extraction: %s", type(exc.orig).__name__
            )
            finish_extraction(
                engine,
                document_id,
                attempt,
                None,
                "Extracted fields could not be saved. Try processing again.",
                True,
            )
    finally:
        engine.dispose()


def finish_extraction(
    engine: Engine,
    document_id: UUID,
    attempt: int,
    suggestions: dict | None,
    error: str | None,
    retryable: bool,
    *,
    extractor_version: str = EXTRACTOR_VERSION,
    notice: str | None = None,
) -> None:
    with Session(engine) as session, session.begin():
        submission = session.get_one(Submission, document_id, with_for_update=True)
        if submission.attempts == attempt and submission.status == "processing":
            submission.status = "needs_review" if suggestions is not None else "failed"
            submission.suggestions = suggestions
            submission.extractor_version = extractor_version
            submission.extraction_notice = notice
            submission.error = error
            submission.retryable = retryable


async def initialize_queue(settings: Settings) -> None:
    engine = database_engine(settings.database_url)
    try:
        with engine.begin() as connection:
            connection.execute(text("CREATE SCHEMA IF NOT EXISTS invoice_queue"))
            if connection.scalar(
                text("SELECT to_regclass('invoice_queue.procrastinate_jobs')")
            ):
                return
    finally:
        engine.dispose()

    queue = create_queue(settings)
    async with queue.open_async():
        await queue.schema_manager.apply_schema_async()


async def run_worker(settings: Settings) -> None:
    queue = create_queue(settings)
    async with queue.open_async():
        recovery = asyncio.create_task(keep_recovering(settings))
        try:
            await queue.run_worker_async(queues=[INVOICE_QUEUE], concurrency=1)
        finally:
            recovery.cancel()
            with suppress(asyncio.CancelledError):
                await recovery


async def keep_recovering(settings: Settings) -> None:
    while True:
        try:
            await recover_stalled_jobs(settings)
        except (ConnectorException, Error) as exc:
            logger.warning("Queue recovery failed with %s", type(exc).__name__)
        await asyncio.sleep(10)


async def recover_stalled_jobs(settings: Settings, *, stale_after: int = 30) -> int:
    queue = create_queue(settings)
    async with await AsyncConnection.connect(
        settings.database_url, connect_timeout=2
    ) as connection:
        lock = await connection.execute(
            "SELECT pg_try_advisory_xact_lock(hashtextextended('invoice-queue-recovery', 0))"
        )
        if await lock.fetchone() != (True,):
            return 0
        async with queue.open_async():
            jobs = await queue.job_manager.get_stalled_jobs(
                queue=INVOICE_QUEUE, seconds_since_heartbeat=stale_after
            )
            for job in jobs:
                await queue.job_manager.retry_job(job)
        return len(jobs)
