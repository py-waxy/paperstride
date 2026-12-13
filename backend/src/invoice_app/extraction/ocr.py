import os
import signal
import sys
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from shutil import rmtree
from subprocess import DEVNULL, Popen, TimeoutExpired

OCR_TIMEOUT_SECONDS = 120
# OCRmyPDF CLI statuses for invalid input, invalid output, and encryption.
UNREADABLE_PDF_EXIT_CODES = {2, 4, 8}


class RejectedDocument(Exception):
    """An original that needs a replacement instead of a processing retry."""


@contextmanager
def ocr_copy(original: Path, pages: list[int]) -> Iterator[Path]:
    # The durable job lock serializes attempts. Clear any scratch from an interrupted run.
    scratch = original.parent.parent / "ocr" / original.stem
    if scratch.exists():
        rmtree(scratch)
    scratch.parent.mkdir(mode=0o700, exist_ok=True)
    scratch.mkdir(mode=0o700)
    output = scratch / "searchable.pdf"
    try:
        command = [
            # Import OCRmyPDF only in this subprocess. It changes pdfminer's font handling.
            sys.executable,
            "-m",
            "ocrmypdf",
            "--plugin",
            "invoice_app.extraction.rasterizer",
            "--mode",
            "redo",
            "--rasterizer",
            "pypdfium",
            "--output-type",
            "pdf",
            "--optimize",
            "0",
            "--jobs",
            "1",
            "--language",
            "eng",
            "--max-image-mpixels",
            "45",
            "--max-ocr-image-mpixels",
            "20",
            "--tesseract-timeout",
            "12",
            "--pages",
            ",".join(map(str, pages)),
            str(original),
            str(output),
        ]
        with Popen(
            command,
            stdout=DEVNULL,
            stderr=DEVNULL,
            env={**os.environ, "TMPDIR": str(scratch), "OMP_THREAD_LIMIT": "1"},
            start_new_session=True,
        ) as process:
            try:
                result = process.wait(timeout=OCR_TIMEOUT_SECONDS)
            except TimeoutExpired as exc:
                try:
                    os.killpg(process.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                process.wait()
                raise RejectedDocument(
                    "Text recognition exceeded the time limit. Upload a shorter or clearer PDF."
                ) from exc
        if result in UNREADABLE_PDF_EXIT_CODES:
            raise RejectedDocument(
                "Text recognition could not read this PDF. Upload an unlocked, clearer PDF."
            )
        if result == -signal.SIGKILL:
            raise RejectedDocument(
                "Text recognition stopped while rendering this PDF. Export it with lower-resolution images and upload it again."
            )
        if result != 0:
            raise RuntimeError("Local text recognition could not finish.")
        yield output
    finally:
        rmtree(scratch)
