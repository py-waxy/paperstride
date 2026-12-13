"use client";

import { Button, Checkbox, Column, Heading, Row, Text } from "@once-ui-system/core";
import { useState, type FormEvent } from "react";
import { api, jsonBody, type DocumentField, type DocumentType } from "../workspace-api";
import { useWorkspaceScope } from "../workspace-scope";
import { ErrorNotice, WorkspaceInput } from "../workspace-components";

const emptyField: DocumentField = { key: "", label: "", kind: "text", required: false, hint: "", choices: [] };

export function TypeEditor({ documentType, onClose }: { documentType?: DocumentType; onClose: () => void }) {
  const { apiPath } = useWorkspaceScope();
  const [fields, setFields] = useState(() => (documentType?.fields ?? [emptyField]).map((field, id) => ({ id, field })));
  const [nextId, setNextId] = useState(fields.length);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>();

  function revise(id: number, changes: Partial<DocumentField>) {
    setFields(previous => previous.map(row => row.id === id ? { id, field: { ...row.field, ...changes } } : row));
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const nextFields = fields.map(({ id, field }) => ({
      ...field,
      choices: field.kind === "choice" ? String(form.get(`choices-${id}`) ?? "").split(",").map(choice => choice.trim()).filter(Boolean) : [],
    }));
    try {
      setPending(true);
      setError(undefined);
      const endpoint = documentType ? `${apiPath}/types/${documentType.id}/versions` : `${apiPath}/types`;
      await api(endpoint, jsonBody({ name: form.get("type-name"), fields: nextFields }));
      onClose();
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  }

  return <form className="platform-form" onSubmit={save}>
    <Heading as="h2" textVariant="heading-strong-m">{documentType ? `Edit ${documentType.name}` : "Create a document type"}</Heading>
    {documentType && <Text onBackground="neutral-medium">Publishing creates a new version for future uploads.</Text>}
    {error != null && <ErrorNotice error={error} />}
    <WorkspaceInput id="type-name" name="type-name" label="Document type name" defaultValue={documentType?.name} required maxLength={100} />
    {fields.map(({ id, field }, index) => <Column key={id} borderTop paddingTop="12" gap="12">
      <Heading as="h3" textVariant="heading-strong-s">Field {index + 1}</Heading>
      <Row gap="12" wrap className="platform-field-inputs">
        <WorkspaceInput id={`field-key-${id}`} label="Field key" value={field.key}
          required pattern="[a-z][a-z0-9_]{0,39}" onChange={event => revise(id, { key: event.target.value })} />
        <WorkspaceInput id={`field-label-${id}`} label="Field label" value={field.label}
          required maxLength={100} onChange={event => revise(id, { label: event.target.value })} />
        <label>Field type<select value={field.kind}
          onChange={event => revise(id, { kind: event.target.value as DocumentField["kind"] })}>
          <option value="text">Text</option><option value="date">Date</option>
          <option value="decimal">Decimal</option><option value="boolean">True or false</option>
          <option value="choice">Single choice</option>
        </select></label>
      </Row>
      <WorkspaceInput id={`field-hint-${id}`} label="Extraction hint" value={field.hint}
        maxLength={240} onChange={event => revise(id, { hint: event.target.value })} />
      {field.kind === "choice" && <WorkspaceInput id={`choices-${id}`} name={`choices-${id}`}
        label="Options separated by commas" defaultValue={field.choices.join(", ")} required />}
      <Row vertical="center" gap="12" wrap>
        <Checkbox checked={field.required} label="Required to verify" onCheckedChange={required => revise(id, { required })} />
        <Button type="button" variant="link" disabled={fields.length <= 1}
          onClick={() => setFields(rows => rows.filter(row => row.id !== id))}>Remove field</Button>
      </Row>
    </Column>)}
    <Row wrap gap="8">
      <Button type="button" variant="secondary" disabled={fields.length >= 20} onClick={() => {
        setFields(rows => [...rows, { id: nextId, field: emptyField }]);
        setNextId(id => id + 1);
      }}>Add field</Button>
      <Button type="submit" loading={pending}>Publish type</Button>
      <Button type="button" variant="link" onClick={onClose}>Cancel</Button>
    </Row>
  </form>;
}
