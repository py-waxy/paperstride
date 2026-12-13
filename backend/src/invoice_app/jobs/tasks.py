from uuid import UUID

from procrastinate import App

from invoice_app.jobs.queue import INVOICE_QUEUE, INVOICE_TASK
from invoice_app.settings import Settings
from invoice_app.worker import extract_submission


def register(queue: App, settings: Settings) -> None:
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
