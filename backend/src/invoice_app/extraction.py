import re
from collections.abc import Iterator
from contextlib import closing
from datetime import date, datetime
from decimal import Decimal
from pathlib import Path
from zipfile import BadZipFile, ZipFile

import pdfplumber
import pypdfium2
from docx import Document as read_docx
from docx.document import Document as WordDocument
from docx.opc.exceptions import PackageNotFoundError
from docx.table import _Cell
from docx.text.paragraph import Paragraph
from lxml.etree import XMLSyntaxError
from pdfminer.pdfexceptions import PDFException
from pdfplumber.page import Page
from pdfplumber.utils.exceptions import PdfminerException

from invoice_app.contracts import InvoiceField, Suggestion
from invoice_app.ocr import RejectedDocument, ocr_copy

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_UPLOAD_BODY_BYTES = MAX_UPLOAD_BYTES + 64 * 1024
MAX_PAGES = 25
MAX_DOCX_BYTES = 50 * 1024 * 1024
MAX_DOCX_PARTS = 512
EXTRACTOR_VERSION = "invoice-formats-5"

TEXT_SEPARATOR = r"(?:[ \t]*:[ \t]*|[ \t]+)"
CURRENCY_SYMBOL = r"(?:(?:US|CA|A|NZ|HK|S)?\$|[€£¥])"
TOTAL_AMOUNT = rf"{CURRENCY_SYMBOL}?[ \t]*-?[0-9][0-9,.]*"
UNREADABLE_GLYPH = re.compile(r"[\x00\ud800-\udfff]")

PATTERNS: dict[InvoiceField, str] = {
    "vendor": r"^[ \t]*(?:vendor|supplier):[ \t]*([^\n]+)$|\A([^\n]+\b(?:Co\.|LLC|Ltd\.?|Inc\.?|Corp\.?))$",
    "invoice_number": rf"^[ \t]*(?:invoice[ \t]+(?:number|no\.?|#){TEXT_SEPARATOR}|invoice:[ \t]*)([^\n]+)$",
    "invoice_date": rf"^[ \t]*(?:invoice[ \t]+date|date[ \t]+of[ \t]+issue){TEXT_SEPARATOR}([^\n]+)$",
    "due_date": r"^[ \t]*(?:due[ \t]+date|date[ \t]+due)\b[ \t]*:?[ \t]*([^\n]*)$",
    "currency": (
        rf"^[ \t]*currency{TEXT_SEPARATOR}([^\n]+)$"
        rf"|^[ \t]*amount[ \t]+due{TEXT_SEPARATOR}{TOTAL_AMOUNT}[ \t]+((?-i:[A-Z]{{3}}))[ \t]*$"
    ),
    "invoice_total": rf"^[ \t]*(?:grand[ \t]+total|invoice[ \t]+total|total){TEXT_SEPARATOR}([^\n]+)$",
}


def normalized_value(field: InvoiceField, raw: str) -> str | None:
    if field in {"invoice_date", "due_date"}:
        if re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}", raw):
            try:
                return date.fromisoformat(raw).isoformat()
            except ValueError:
                pass
        if re.fullmatch(r"[A-Za-z]{3,9} [0-9]{1,2}, [0-9]{4}", raw):
            for month in ("%B", "%b"):
                try:
                    return datetime.strptime(raw, month + " %d, %Y").date().isoformat()
                except ValueError:
                    continue
        return None
    if field == "invoice_total":
        raw = re.sub(rf"^{CURRENCY_SYMBOL}[ \t]*", "", raw)
        if re.fullmatch(r"-?(?:[0-9]+|[0-9]{1,3}(?:,[0-9]{3})+)(?:\.[0-9]{1,4})?", raw):
            amount = raw.replace(",", "")
            if re.fullmatch(r"-?[0-9]{1,14}(?:\.[0-9]{1,4})?", amount):
                return format(Decimal(amount), "f")
        return None
    if field == "currency":
        return raw.upper() if re.fullmatch(r"[A-Za-z]{3}", raw) else None
    limit = 200 if field == "vendor" else 120
    return raw if 0 < len(raw) <= limit else None


def pdfium_page_text(source: Path, page_number: int) -> str:
    try:
        with (
            closing(pypdfium2.PdfDocument(source)) as pdf,
            closing(pdf[page_number - 1]) as page,
            closing(page.get_textpage()) as text,
        ):
            return "\n".join(text.get_text_bounded().splitlines())
    except (pypdfium2.PdfiumError, UnicodeError):
        return ""


def recover_pdf_value(raw: str, pattern: str, alternate_text: str) -> str:
    # Use the second reader only if all readable glyphs agree and it gives a
    # single value for the same label. Leave unresolved glyphs for review.
    template = r"[^\x00\ud800-\udfff\r\n]".join(
        re.escape(part) for part in UNREADABLE_GLYPH.split(raw)
    )
    candidates = {
        group.strip()
        for match in re.finditer(pattern, alternate_text, re.MULTILINE | re.IGNORECASE)
        for group in match.groups()
        if group is not None and re.fullmatch(template, group.strip())
    }
    return candidates.pop() if len(candidates) == 1 else raw


def read_pdf_page(
    page: Page,
    hits: dict[InvoiceField, list[Suggestion]] | None,
    *,
    source: Path,
    original: bool,
    captured: list[tuple[int, str]] | None = None,
) -> bool:
    text = page.extract_text()
    if not re.search(r"\w", text):
        return False
    if captured is not None:
        captured.append((page.page_number, text))
    if hits is None:
        return True
    patterns = PATTERNS
    has_issuer_columns = bool(
        re.search(r"(?im)^[ \t]*invoice[ \t]*$", text)
        and re.search(r"(?im)^[ \t]*date[ \t]+of[ \t]+issue\b", text)
    )
    if has_issuer_columns:
        patterns = {
            **patterns,
            "vendor": patterns["vendor"]
            + r"|^[ \t]*(\S(?:[^\n]*?\S)?)[ \t]{3,}bill[ \t]+to[ \t]*$",
        }
    alternate_text = None
    for field, pattern in patterns.items():
        for match in page.search(
            f"(?m){pattern}",
            case=False,
            layout=has_issuer_columns and field == "vendor",
            return_chars=False,
        ):
            raw = next(group for group in match["groups"] if group is not None).strip()
            if UNREADABLE_GLYPH.search(raw):
                if alternate_text is None:
                    alternate_text = pdfium_page_text(source, page.page_number)
                raw = recover_pdf_value(raw, pattern, alternate_text)
                if (
                    not original
                    and UNREADABLE_GLYPH.search(raw)
                    and any(
                        hit.page == page.page_number and hit.state == "suggested"
                        for hit in hits[field]
                    )
                ):
                    continue
            box = None
            if original and page.rotation == 0 and page.cropbox == page.mediabox:
                left, top = page.bbox[:2]
                box = (
                    (match["x0"] - left) / page.width,
                    (match["top"] - top) / page.height,
                    (match["x1"] - left) / page.width,
                    (match["bottom"] - top) / page.height,
                )
            hits[field].append(suggest(field, raw, page=page.page_number, box=box))
    return True


def read_pdf(
    path: Path,
    hits: dict[InvoiceField, list[Suggestion]] | None,
    captured: list[tuple[int, str]] | None = None,
) -> bool:
    pages_to_ocr = []
    readable = False
    try:
        with pdfplumber.open(path) as pdf:
            if pdf.doc.encryption:
                raise RejectedDocument("Upload an unlocked PDF.")
            if len(pdf.pages) > MAX_PAGES:
                raise RejectedDocument(f"Choose a PDF with at most {MAX_PAGES} pages.")
            for page in pdf.pages:
                has_text = read_pdf_page(
                    page, hits, source=path, original=True, captured=captured
                )
                readable |= has_text
                if page.images or not has_text:
                    pages_to_ocr.append(page.page_number)
                page.close()
    except (PDFException, PdfminerException) as exc:
        raise RejectedDocument(
            "This PDF could not be read. Upload an unlocked, readable PDF."
        ) from exc

    if pages_to_ocr:
        with (
            ocr_copy(path, pages_to_ocr) as working_copy,
            pdfplumber.open(working_copy, pages=pages_to_ocr) as pdf,
        ):
            for page in pdf.pages:
                readable |= read_pdf_page(
                    page, hits, source=working_copy, original=False, captured=captured
                )
                page.close()
    if not readable:
        raise RejectedDocument("No readable text was found. Upload a clearer PDF.")
    return bool(pages_to_ocr)


def docx_blocks(
    container: WordDocument | _Cell, prefix: str = ""
) -> Iterator[tuple[str, str]]:
    paragraphs = tables = 0
    for block in container.iter_inner_content():
        if isinstance(block, Paragraph):
            paragraphs += 1
            yield from (
                (f"{prefix}Paragraph {paragraphs}", line)
                for line in block.text.splitlines()
            )
            continue
        tables += 1
        for row_number, row in enumerate(block.rows, 1):
            cells = row.cells
            location = f"{prefix}Table {tables}, row {row_number}"
            if len(cells) == 2:
                label, value = (cell.text.strip() for cell in cells)
                if label and "\n" not in label and "\n" not in value:
                    yield location, f"{label.rstrip(':')}: {value}"
            for column, cell in enumerate(cells, 1):
                yield from docx_blocks(cell, f"{location}, column {column}, ")


def read_word(
    path: Path,
    hits: dict[InvoiceField, list[Suggestion]] | None,
    captured: list[tuple[str, str]] | None = None,
) -> None:
    try:
        with ZipFile(path) as package:
            entries = package.infolist()
            if (
                len(entries) > MAX_DOCX_PARTS
                or sum(entry.file_size for entry in entries) > MAX_DOCX_BYTES
            ):
                raise RejectedDocument(
                    "This DOCX exceeds the processing limit. Upload a smaller DOCX."
                )
            if any(entry.flag_bits & 1 for entry in entries):
                raise RejectedDocument("Upload an unlocked DOCX.")
        document = read_docx(path)
    except (
        BadZipFile,
        PackageNotFoundError,
        XMLSyntaxError,
        KeyError,
        ValueError,
        RecursionError,
    ) as exc:
        if isinstance(exc, RejectedDocument):
            raise
        raise RejectedDocument(
            "This DOCX could not be read. Upload an unlocked, readable DOCX."
        ) from exc

    readable = False
    for location, line in docx_blocks(document):
        readable |= bool(re.search(r"\w", line))
        if captured is not None:
            captured.append((location, line))
        if hits is None:
            continue
        for field, pattern in PATTERNS.items():
            if match := re.search(pattern, line, re.IGNORECASE):
                raw = next(
                    group for group in match.groups() if group is not None
                ).strip()
                hits[field].append(suggest(field, raw, location=location))
    if not readable:
        raise RejectedDocument(
            "No selectable text was found. Upload a scanned PDF or a DOCX with selectable text."
        )


def suggest(field: InvoiceField, raw: str, **location) -> Suggestion:
    value = None if UNREADABLE_GLYPH.search(raw) else normalized_value(field, raw)
    return Suggestion(
        state="suggested" if value is not None else "ambiguous",
        value=value,
        raw=UNREADABLE_GLYPH.sub("\ufffd", raw)[:240],
        **location,
    )


def extract_invoice(path: Path) -> dict[InvoiceField, Suggestion]:
    hits: dict[InvoiceField, list[Suggestion]] = {field: [] for field in PATTERNS}
    used_ocr = False
    if path.suffix == ".docx":
        read_word(path, hits)
    else:
        used_ocr = read_pdf(path, hits)

    suggestions = {}
    for field, candidates in hits.items():
        if not candidates:
            # When OCR misses a date, only the reviewer can verify that it was absent.
            suggestions[field] = Suggestion(
                state=("ambiguous" if used_ocr else "absent")
                if field == "due_date"
                else "missing"
            )
        elif len({candidate.value for candidate in candidates}) == 1:
            suggestions[field] = candidates[0]
        else:
            suggestions[field] = candidates[0].model_copy(
                update={"state": "ambiguous", "value": None}
            )
    return suggestions
