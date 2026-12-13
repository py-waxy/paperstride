import re
from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints, model_validator
from sqlalchemy import select
from sqlalchemy.orm import Session

from invoice_app.database import DocumentType, DocumentTypeVersion, Submission

Name = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)
]
FieldKey = Annotated[str, StringConstraints(pattern=r"^[a-z][a-z0-9_]{0,39}$")]
Starter = Literal["accounting", "guidelines", "brand", "blank"]


class FieldDefinition(BaseModel):
    model_config = ConfigDict(extra="forbid")

    key: FieldKey
    label: Name
    kind: Literal["text", "date", "decimal", "boolean", "choice"]
    required: bool = False
    hint: str = Field(default="", max_length=240)
    choices: list[Name] = Field(default_factory=list, max_length=25)

    @model_validator(mode="after")
    def validate_choices(self):
        if bool(self.choices) != (self.kind == "choice") or len(
            set(self.choices)
        ) != len(self.choices):
            raise ValueError(
                "Choice fields need distinct options. Other fields have no options."
            )
        return self


class DocumentTypeInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Name
    fields: list[FieldDefinition] = Field(min_length=1, max_length=20)

    @model_validator(mode="after")
    def unique_fields(self):
        if len({field.key for field in self.fields}) != len(self.fields):
            raise ValueError("Field keys must be unique.")
        return self


class DocumentTypeDetail(BaseModel):
    id: UUID
    version_id: UUID
    version: int
    name: str
    kind: Literal["invoice", "custom"]
    archived: bool
    fields: list[FieldDefinition]


def submission_type(session: Session, submission: Submission):
    if submission.type_version_id is None:
        return None
    version = session.get_one(DocumentTypeVersion, submission.type_version_id)
    return type_detail(session.get_one(DocumentType, version.type_id), version)


def type_detail(
    document_type: DocumentType, version: DocumentTypeVersion
) -> DocumentTypeDetail:
    return DocumentTypeDetail(
        id=document_type.id,
        version_id=version.id,
        version=version.version,
        name=version.name,
        kind=document_type.kind,
        archived=document_type.archived,
        fields=version.fields,
    )


def publish_version(
    session: Session, document_type: DocumentType, definition: DocumentTypeInput
):
    previous = session.scalar(
        select(DocumentTypeVersion.version)
        .where(
            DocumentTypeVersion.type_id == document_type.id,
        )
        .order_by(DocumentTypeVersion.version.desc())
        .limit(1)
    )
    version = DocumentTypeVersion(
        type_id=document_type.id,
        version=(previous or 0) + 1,
        name=definition.name,
        fields=[field.model_dump() for field in definition.fields],
    )
    session.add(version)
    session.flush()
    return type_detail(document_type, version)


def seed_type(session: Session, workspace_id: UUID, starter: Starter) -> None:
    if starter == "blank":
        return
    document_type = DocumentType(
        workspace_id=workspace_id,
        kind="invoice" if starter == "accounting" else "custom",
    )
    session.add(document_type)
    session.flush()
    if starter == "accounting":
        session.add(
            DocumentTypeVersion(
                type_id=document_type.id, version=1, name="Invoice", fields=[]
            )
        )
        return
    fields = [FieldDefinition(key="title", label="Title", kind="text", required=True)]
    if starter == "guidelines":
        fields.extend(
            [
                FieldDefinition(key="owner", label="Owner", kind="text"),
                FieldDefinition(
                    key="effective_date", label="Effective date", kind="date"
                ),
            ]
        )
    else:
        fields.extend(
            [
                FieldDefinition(key="brand", label="Brand", kind="text"),
                FieldDefinition(key="category", label="Document category", kind="text"),
            ]
        )
    fields.append(FieldDefinition(key="version", label="Version", kind="text"))
    publish_version(
        session,
        document_type,
        DocumentTypeInput(
            name="Guideline" if starter == "guidelines" else "Brand document",
            fields=fields,
        ),
    )


def typed_value(field: FieldDefinition, raw: str) -> str:
    value = raw.strip()
    if not value or len(value) > 1000 or "\x00" in value:
        raise ValueError("Enter a value of at most 1000 characters.")
    if field.kind == "date":
        if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
            raise ValueError("Use YYYY-MM-DD.")
        return date.fromisoformat(value).isoformat()
    if field.kind == "decimal" and not re.fullmatch(r"-?\d{1,14}(?:\.\d{1,8})?", value):
        raise ValueError("Enter a decimal without currency symbols or separators.")
    if field.kind == "boolean" and value not in {"true", "false"}:
        raise ValueError("Choose true or false.")
    if field.kind == "choice" and value not in field.choices:
        raise ValueError("Choose a listed option.")
    return value
