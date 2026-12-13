import subprocess
import sys
from pathlib import Path
from unittest.mock import Mock

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from invoice_app.api import create_app
from invoice_app.storage import write_private_file


def test_health_reports_database_failure_without_connection_details(monkeypatch):
    engine = Mock()
    engine.connect.side_effect = OperationalError(
        None, None, Exception("private details")
    )
    monkeypatch.setattr("invoice_app.api.database_engine", lambda _url: engine)

    with TestClient(create_app()) as client:
        response = client.get("/api/health")

    assert response.status_code == 503
    assert response.json() == {"status": "unavailable"}
    assert response.headers["cache-control"] == "no-store"
    engine.dispose.assert_called_once()


def test_api_import_does_not_load_parsers():
    script = """
import sys
import invoice_app.api  # noqa: F401
blocked = [name for name in ("pdfplumber", "docx", "invoice_app.extraction.ocr") if name in sys.modules]
raise SystemExit(0 if not blocked else f"loaded {blocked}")
"""
    result = subprocess.run(
        [sys.executable, "-c", script],
        check=False,
        capture_output=True,
        text=True,
    )
    assert result.returncode == 0, result.stdout + result.stderr


def test_atomic_write_cleans_up_when_replace_fails(tmp_path, monkeypatch):
    destination = tmp_path / "private" / "invoice.pdf"
    write_private_file(destination, b"original content")

    def fail_to_replace(_path, _destination):
        raise OSError("replace failed")

    monkeypatch.setattr(Path, "replace", fail_to_replace)
    with pytest.raises(OSError, match="replace failed"):
        write_private_file(destination, b"replacement content")

    assert destination.read_bytes() == b"original content"
    assert list(destination.parent.iterdir()) == [destination]
