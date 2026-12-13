import json
from pathlib import Path
from shutil import copyfile
from zipfile import ZIP_DEFLATED, ZipFile

import pdfplumber
import pikepdf
import pytest

from invoice_app.extraction.invoice import (
    MAX_DOCX_BYTES,
    MAX_PAGES,
    extract_invoice,
    suggest,
)
from invoice_app.extraction.ocr import RejectedDocument

FIXTURES = Path(__file__).parent / "fixtures"
CASES = json.loads((FIXTURES / "invoice-formats.expected.json").read_text())


@pytest.mark.parametrize("filename", CASES)
def test_synthetic_formats_match_expected_outcomes(filename, tmp_path):
    originals = tmp_path / "originals"
    originals.mkdir()
    path = originals / filename
    contents = (FIXTURES / filename).read_bytes()
    path.write_bytes(contents)
    expected = CASES[filename]
    if expected["status"] == "failed":
        with pytest.raises(RejectedDocument, match="Upload"):
            extract_invoice(path)
    else:
        suggestions = extract_invoice(path)
        assert {key: hit.value for key, hit in suggestions.items()} == expected[
            "fields"
        ]
        total = suggestions["invoice_total"]
        assert total.raw == "125.40"
        if filename.endswith(".docx"):
            assert total.location == "Table 1, row 5"
            assert suggestions["vendor"].location == "Paragraph 1"
            assert suggestions["due_date"].state == "absent"
        elif filename == "invoice-mixed.pdf":
            assert total.page == 2 and total.box is None
            assert suggestions["vendor"].box is not None
            assert suggestions["invoice_date"].page == 1
            assert suggestions["invoice_date"].box is None
        elif filename == "invoice-0042.pdf":
            assert total.page == 1 and total.box is not None
    assert path.read_bytes() == contents
    scratch = tmp_path / "ocr"
    assert not scratch.exists() or not list(scratch.iterdir())


def test_document_processing_limits(tmp_path):
    pdf = tmp_path / "too-many-pages.pdf"
    with pikepdf.Pdf.new() as document:
        for _ in range(MAX_PAGES + 1):
            document.add_blank_page()
        document.save(pdf)
    with pytest.raises(RejectedDocument, match=r"at most 25 pages"):
        extract_invoice(pdf)
    assert not (tmp_path.parent / "ocr" / pdf.stem).exists()

    docx = tmp_path / "expanded.docx"
    with (
        ZipFile(docx, "w", compression=ZIP_DEFLATED) as package,
        package.open("large-part.xml", "w") as part,
    ):
        for _ in range(MAX_DOCX_BYTES // (1024 * 1024) + 1):
            part.write(b" " * (1024 * 1024))
    assert docx.stat().st_size < 100_000
    with pytest.raises(RejectedDocument, match="exceeds the processing limit"):
        extract_invoice(docx)


def test_dense_embedded_graphic_keeps_digital_invoice_readable(tmp_path):
    originals = tmp_path / "originals"
    originals.mkdir()
    path = originals / "dense-graphic.pdf"
    with pikepdf.open(FIXTURES / "invoice-0042.pdf") as pdf:
        # A 1,000-pixel image placed in a 40-point square would drive a
        # full Letter-page render above 260 megapixels without the cap.
        square = pdf.make_stream(
            bytes(1_000_000),
            Type=pikepdf.Name.XObject,
            Subtype=pikepdf.Name.Image,
            Width=1000,
            Height=1000,
            ColorSpace=pikepdf.Name.DeviceGray,
            BitsPerComponent=8,
        )
        page = pdf.pages[0]
        page.Resources["/XObject"] = pikepdf.Dictionary(DenseGraphic=square)
        page.contents_add(b"q 40 0 0 40 500 700 cm /DenseGraphic Do Q\n")
        pdf.save(path)

    contents = path.read_bytes()
    suggestions = extract_invoice(path)
    assert {key: hit.value for key, hit in suggestions.items()} == CASES[
        "invoice-0042.pdf"
    ]["fields"]
    assert suggestions["invoice_total"].box is not None
    assert path.read_bytes() == contents
    assert not list((tmp_path / "ocr").iterdir())


@pytest.mark.parametrize(
    ("currency", "damaged_separator", "recover_separator"),
    [
        ("USD", False, False),
        ("", False, False),
        ("USD", True, False),
        ("USD", True, True),
    ],
)
def test_invoice_with_issuer_columns_and_named_dates(
    currency, damaged_separator, recover_separator, tmp_path, monkeypatch
):
    path = tmp_path / "invoice-columns.pdf"
    with pikepdf.Pdf.new() as pdf:
        page = pdf.add_blank_page(page_size=(612, 792))
        font = pikepdf.Dictionary(
            Type=pikepdf.Name.Font,
            Subtype=pikepdf.Name.Type1,
            BaseFont=pikepdf.Name.Helvetica,
        )
        if damaged_separator:
            font.ToUnicode = pdf.make_stream(
                b"""
/CIDInit /ProcSet findresource begin
12 dict begin
begincmap
/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def
/CMapName /BrokenSeparator def
/CMapType 2 def
1 begincodespacerange
<00> <FF>
endcodespacerange
1 beginbfchar
<2D> <0000>
endbfchar
endcmap
CMapName currentdict /CMap defineresource pop
end
end
"""
            )
        page.Resources = pikepdf.Dictionary(Font=pikepdf.Dictionary(Body=font))
        lines = [
            (60, 730, "Invoice"),
            (60, 700, "Invoice number EX-0042"),
            (60, 680, "Date of issue April 9, 2026"),
            (60, 660, "Date due April 30, 2026"),
            (60, 630, "Example Paper Supply"),
            (310, 630, "Bill to"),
            (310, 610, "Synthetic Customer"),
            (60, 410, "Subtotal $100.00"),
            (60, 390, "Total $125.40"),
            (60, 370, ("Amount due $25.40 " + currency).rstrip()),
        ]
        page.Contents = pdf.make_stream(
            "\n".join(
                f"BT /Body 12 Tf {x} {y} Td ({text}) Tj ET" for x, y, text in lines
            ).encode("ascii")
        )
        pdf.save(path)

    if damaged_separator:
        with pdfplumber.open(path) as pdf:
            assert "EX\x000042" in pdf.pages[0].extract_text()
    if recover_separator:
        monkeypatch.setattr(
            "invoice_app.extraction.invoice.pdfium_page_text",
            lambda *_: "Invoice number EX-0042\nInvoice number OTHER-0042",
        )
    suggestions = extract_invoice(path)
    assert {key: hit.value for key, hit in suggestions.items()} == {
        "vendor": "Example Paper Supply",
        "invoice_number": "EX-0042"
        if recover_separator or not damaged_separator
        else None,
        "invoice_date": "2026-04-09",
        "due_date": "2026-04-30",
        "currency": currency or None,
        "invoice_total": "125.40",
    }
    assert suggestions["invoice_total"].raw == "$125.40"
    assert suggestions["vendor"].box is not None


def test_unresolved_glyph_preserves_safe_evidence_for_review():
    field = suggest("invoice_number", "INV\x000042", page=1)
    assert field.state == "ambiguous" and field.value is None
    assert field.raw == "INV\ufffd0042"


def test_ocr_timeout_removes_interrupted_scratch(tmp_path, monkeypatch):
    originals = tmp_path / "originals"
    originals.mkdir()
    path = originals / "scan.pdf"
    copyfile(FIXTURES / "invoice-scan.pdf", path)
    scratch = tmp_path / "ocr" / path.stem
    scratch.mkdir(parents=True)
    (scratch / "abandoned.pdf").write_bytes(b"synthetic temporary file")
    monkeypatch.setattr("invoice_app.extraction.ocr.OCR_TIMEOUT_SECONDS", 0)

    with pytest.raises(RejectedDocument, match="time limit"):
        extract_invoice(path)
    assert not scratch.exists()
    assert path.read_bytes() == (FIXTURES / "invoice-scan.pdf").read_bytes()
