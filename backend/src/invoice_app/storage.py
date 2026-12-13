from pathlib import Path
from tempfile import NamedTemporaryFile
from uuid import UUID

from invoice_app.contracts import DocumentFormat


def document_format(filename: str) -> DocumentFormat:
    return "docx" if filename.lower().endswith(".docx") else "pdf"


def original_path(
    root: Path,
    document_id: UUID,
    format: DocumentFormat = "pdf",
    *,
    workspace_id: UUID | None = None,
) -> Path:
    if workspace_id is not None:
        root = root / "workspaces" / str(workspace_id)
    return root / "originals" / f"{document_id}.{format}"


def stored_original_path(
    root: Path, document_id: UUID, workspace_id: UUID, key: str
) -> Path:
    # Earlier uploads stored a basename. Workspace uploads store a path relative to the private root.
    format = document_format(key)
    legacy = original_path(root, document_id, format)
    if key == legacy.name:
        return legacy
    original = original_path(root, document_id, format, workspace_id=workspace_id)
    if key != original.relative_to(root).as_posix():
        raise ValueError("Unexpected original storage key.")
    return original


def write_private_file(destination: Path, content: bytes) -> None:
    destination.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
    with NamedTemporaryFile(
        dir=destination.parent,
        prefix=f".{destination.name}.",
        suffix=".tmp",
        delete=False,
    ) as stream:
        staged = Path(stream.name)
        try:
            stream.write(content)
            stream.close()
            staged.replace(destination)
        finally:
            staged.unlink(missing_ok=True)
