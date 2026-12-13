from urllib.error import URLError

from invoice_app.extraction import custom as custom_extraction
from invoice_app.extraction.custom import Candidate, SourceLine, extract_custom
from invoice_app.review.document_types import FieldDefinition


def test_model_candidates_require_exact_typed_evidence(tmp_path, monkeypatch):
    monkeypatch.setattr(
        custom_extraction,
        "source_lines",
        lambda path: [
            SourceLine(1, "Title: Draft handbook"),
            SourceLine(2, "Effective 2026-01-15"),
            SourceLine(3, "Title: Updated handbook"),
        ],
    )
    monkeypatch.setattr(
        custom_extraction,
        "model_candidates",
        lambda *args, **kwargs: [
            Candidate(key="date", line=1, quote="2026-01-15"),
            Candidate(key="fabricated", line=0, quote="Invented evidence"),
            Candidate(key="fabricated", line=500, quote="A real word"),
        ],
    )
    fields = [
        FieldDefinition(key="date", label="Effective date", kind="date"),
        FieldDefinition(key="title", label="Title", kind="text"),
        FieldDefinition(key="fabricated", label="Missing", kind="text"),
    ]
    suggestions, notice, version = extract_custom(
        tmp_path / "test.pdf", fields, "http://ollama:11434", "test"
    )
    assert notice is None
    assert version == "custom-model-v1:test"
    assert suggestions["date"].value == "2026-01-15"
    assert suggestions["date"].page == 2
    assert suggestions["title"].state == "ambiguous"
    assert suggestions["fabricated"].state == "missing"


def test_model_failure_preserves_local_suggestions(tmp_path, monkeypatch):
    monkeypatch.setattr(
        custom_extraction,
        "source_lines",
        lambda path: [SourceLine("Paragraph 1", "Title: Handbook")],
    )

    def unavailable(*args, **kwargs):
        raise URLError("Synthetic outage")

    monkeypatch.setattr(custom_extraction, "model_candidates", unavailable)
    fields = [FieldDefinition(key="title", label="Title", kind="text")]
    suggestions, notice, _ = extract_custom(
        tmp_path / "test.docx", fields, "http://ollama:11434", "test"
    )
    assert suggestions["title"].value == "Handbook"
    assert notice and "Verify the fields" in notice
