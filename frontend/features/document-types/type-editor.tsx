"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { api, jsonBody } from "@/lib/api/browser";
import type { DocumentField, DocumentType } from "@/lib/api/types";
import { useWorkspaceScope } from "@/features/workspace/scope";
import { ErrorNotice, WorkspaceInput, WorkspaceSelect } from "@/components/workspace";

const emptyField: DocumentField = { key: "", label: "", kind: "text", required: false, hint: "", choices: [] };

export function TypeEditor({ documentType, onClose }: { documentType?: DocumentType; onClose: () => void }) {
  const { apiPath } = useWorkspaceScope();
  const [fields, setFields] = useState(() => (documentType?.fields ?? [emptyField]).map((field, id) => ({ id, field })));
  const [nextId, setNextId] = useState(fields.length);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>();

  useEffect(() => {
    document.getElementById("type-name")?.focus();
  }, []);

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

  return (
    <form className="platform-form" onSubmit={save}>
      {error != null && <ErrorNotice error={error} />}
      <WorkspaceInput id="type-name" name="type-name" label="Document type name" defaultValue={documentType?.name} required maxLength={100} />
      {fields.map(({ id, field }, index) => (
        <div key={id} className="flex flex-col gap-3 border-t border-border pt-3">
          <h2 className="m-0 text-base font-semibold">Field {index + 1}</h2>
          <div className="platform-field-inputs flex flex-wrap gap-3">
            <WorkspaceInput
              id={`field-key-${id}`}
              label="Field key"
              value={field.key}
              required
              pattern="[a-z][a-z0-9_]{0,39}"
              onChange={event => revise(id, { key: event.target.value })}
            />
            <WorkspaceInput
              id={`field-label-${id}`}
              label="Field label"
              value={field.label}
              required
              maxLength={100}
              onChange={event => revise(id, { label: event.target.value })}
            />
            <WorkspaceSelect
              id={`field-kind-${id}`}
              label="Field type"
              value={field.kind}
              onChange={event => revise(id, { kind: event.target.value as DocumentField["kind"] })}
            >
              <option value="text">Text</option>
              <option value="date">Date</option>
              <option value="decimal">Decimal</option>
              <option value="boolean">True or false</option>
              <option value="choice">Single choice</option>
            </WorkspaceSelect>
          </div>
          <WorkspaceInput
            id={`field-hint-${id}`}
            label="Extraction hint"
            value={field.hint}
            maxLength={240}
            onChange={event => revise(id, { hint: event.target.value })}
          />
          {field.kind === "choice" && (
            <WorkspaceInput
              id={`choices-${id}`}
              name={`choices-${id}`}
              label="Options separated by commas"
              defaultValue={field.choices.join(", ")}
              required
            />
          )}
          <div className="flex flex-wrap items-center gap-3">
            <Label className="flex items-center gap-2 font-normal">
              <Checkbox
                checked={field.required}
                onCheckedChange={checked => revise(id, { required: checked === true })}
              />
              Required to verify
            </Label>
            <Button
              type="button"
              variant="link"
              disabled={fields.length <= 1}
              onClick={() => setFields(rows => rows.filter(row => row.id !== id))}
            >
              Remove field
            </Button>
          </div>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="secondary"
          disabled={fields.length >= 20}
          onClick={() => {
            setFields(rows => [...rows, { id: nextId, field: emptyField }]);
            setNextId(id => id + 1);
          }}
        >
          Add field
        </Button>
        <Button type="submit" disabled={pending}>{pending ? "Publishing…" : "Publish type"}</Button>
        <Button type="button" variant="link" onClick={onClose}>Cancel</Button>
      </div>
    </form>
  );
}
