import os
from dataclasses import dataclass
from pathlib import Path
from typing import Self

DEFAULT_DATABASE_URL = "postgresql://invoice:invoice@127.0.0.1:55432/invoice"


@dataclass(frozen=True)
class Settings:
    database_url: str
    data_dir: Path
    secure_cookies: bool = False
    ui_origins: tuple[str, ...] = ("http://127.0.0.1:3000", "http://localhost:3000")
    local_model_url: str | None = None
    local_model: str = "qwen2.5:7b"

    def __post_init__(self) -> None:
        if self.local_model_url not in {
            None,
            "http://ollama:11434",
            "http://127.0.0.1:11434",
        }:
            raise ValueError(
                "Use the local Ollama service or loopback for document extraction."
            )

    @classmethod
    def from_env(cls) -> Self:
        return cls(
            database_url=os.environ.get("DATABASE_URL", DEFAULT_DATABASE_URL),
            data_dir=Path(
                os.environ.get("INVOICE_DATA_DIR", "../.local/invoices")
            ).resolve(),
            secure_cookies=os.environ.get("INVOICE_SECURE_COOKIES") == "1",
            local_model_url=os.environ.get("PAPERSTRIDE_LOCAL_MODEL_URL") or None,
            local_model=os.environ.get("PAPERSTRIDE_LOCAL_MODEL", "qwen2.5:7b"),
            ui_origins=tuple(
                origin.strip()
                for origin in os.environ.get(
                    "INVOICE_UI_ORIGINS", "http://127.0.0.1:3000,http://localhost:3000"
                ).split(",")
            ),
        )
