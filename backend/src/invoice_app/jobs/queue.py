from procrastinate import App, PsycopgConnector
from sqlalchemy import Connection, text

from invoice_app.database import Document
from invoice_app.settings import Settings

INVOICE_QUEUE = "invoices"
INVOICE_TASK = "invoice_app.extract_invoice"


def create_queue(settings: Settings) -> App:
    return App(
        connector=PsycopgConnector(
            conninfo=settings.database_url,
            kwargs={"options": "-c search_path=invoice_queue"},
            min_size=1,
            max_size=4,
            timeout=5,
        )
    )


def enqueue_invoice(
    queue: App, connection: Connection, document: Document, attempt: int
) -> None:
    # Deferral and the submission update commit together in PostgreSQL.
    connection.execute(text("SET LOCAL search_path TO invoice_queue, public"))
    key = f"invoice:{document.id}"
    queue.configure_task(
        INVOICE_TASK,
        queue=INVOICE_QUEUE,
        lock=key,
        queueing_lock=key,
        connection=connection.connection.driver_connection,
    ).defer(
        document_id=str(document.id),
        attempt=attempt,
        workspace_id=str(document.workspace_id),
    )
