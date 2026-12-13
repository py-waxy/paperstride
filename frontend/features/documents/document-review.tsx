"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { useRef, useState, type FormEvent } from "react";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { api, jsonBody } from "@/lib/api/browser";
import { ApiError, type DocumentDetail } from "@/lib/api/types";
import { useWorkspaceScope } from "@/features/workspace/scope";
import { ErrorNotice, Loading, OriginalLink, WorkspaceInput, WorkspaceSelect } from "@/components/workspace";

const PdfPreview = dynamic(() => import("./pdf-preview"), {
  ssr: false, loading: () => <Loading>Loading PDF preview…</Loading>,
});

export function DocumentReview({ document, reload, retry, retrying }: {
  document: DocumentDetail; reload: () => void; retry: () => Promise<void>; retrying: boolean;
}) {
  const { apiPath, pagePath } = useWorkspaceScope();
  const [selected, setSelected] = useState<string>();
  const [page, setPage] = useState(1);
  const [duplicates, setDuplicates] = useState(document.duplicates);
  const [confirmed, setConfirmed] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>();
  const excerpt = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLElement>(null);
  const source = `/api${apiPath}/documents/${document.id}/source`;
  const fields = document.document_type?.fields ?? [];
  const suggestions = document.suggestions as Record<string, NonNullable<DocumentDetail["suggestions"]>[keyof NonNullable<DocumentDetail["suggestions"]>]> | null;
  const evidence = selected ? suggestions?.[selected] : undefined;
  const ordered = [...fields.filter(field => suggestions?.[field.key]?.state !== "suggested"),
    ...fields.filter(field => suggestions?.[field.key]?.state === "suggested")];

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const values = Object.fromEntries(fields.map(field => [field.key, data.get(field.key) || null]));
    const absent = fields.filter(field => data.has(`absent-${field.key}`)).map(field => field.key);
    await submit("verify", { revision: document.revision, values, absent, duplicate_ids: duplicates.map(match => match.document_id) });
  }

  async function submit(action: "verify" | "dismiss-duplicate", payload: object) {
    setPending(true);
    setError(undefined);
    try {
      await api(`${apiPath}/documents/${document.id}/${action}`, jsonBody(payload));
      reload();
    } catch (failure) {
      if (failure instanceof ApiError && failure.duplicates) {
        setDuplicates(failure.duplicates);
        setConfirmed(false);
      }
      setError(failure);
    } finally {
      setPending(false);
    }
  }

  if (document.record) {
    return (
      <section className="flex flex-col gap-4 rounded-xl border border-border bg-background p-5">
        <div className="flex flex-wrap justify-between gap-2">
          <h2 className="m-0 text-lg font-semibold">Verified record</h2>
          {document.can_view_source && <OriginalLink href={source} format={document.format} />}
        </div>
        <dl className="platform-record">
          {fields.map(field => (
            <div key={field.key}>
              <dt>{field.label}</dt>
              <dd>{document.record?.[field.key] ?? "Absent"}</dd>
            </div>
          ))}
        </dl>
      </section>
    );
  }

  return (
    <div className="platform-review">
      <form className="platform-form" onSubmit={save}>
        <h2 className="m-0 text-lg font-semibold">Verify extracted fields</h2>
        {document.extraction_notice && (
          <Alert>
            <AlertTitle>{document.extraction_notice}</AlertTitle>
          </Alert>
        )}
        {error != null && <ErrorNotice error={error} />}
        {duplicates.length > 0 && (
          <div className="flex flex-col gap-2">
            <Alert>
              <AlertTitle>Identical files in this workspace</AlertTitle>
              <div className="mt-2 flex flex-col gap-1">
                {duplicates.map(match => (
                  <Link key={match.document_id} href={`${pagePath}/documents/${match.document_id}`}>{match.filename}</Link>
                ))}
              </div>
            </Alert>
            <Label className="flex items-center gap-2 font-normal">
              <Checkbox checked={confirmed} onCheckedChange={checked => setConfirmed(checked === true)} />
              I reviewed the matches and this record is distinct
            </Label>
          </div>
        )}
        {ordered.map(field => {
          const suggestion = suggestions?.[field.key];
          const initial = suggestion?.value ?? "";
          const id = `review-${field.key}`;
          return (
            <div key={field.key} className="flex flex-col gap-2 border-t border-border pt-3">
              {field.kind === "choice" || field.kind === "boolean" ? (
                <WorkspaceSelect id={id} name={field.key} label={field.label} defaultValue={initial} required={field.required}>
                  <option value="">Choose a value</option>
                  {(field.kind === "boolean" ? ["true", "false"] : field.choices).map(choice => (
                    <option key={choice}>{choice}</option>
                  ))}
                </WorkspaceSelect>
              ) : (
                <WorkspaceInput
                  id={id}
                  name={field.key}
                  label={field.label}
                  type={field.kind === "date" ? "date" : "text"}
                  inputMode={field.kind === "decimal" ? "decimal" : undefined}
                  required={field.required}
                  defaultValue={initial}
                  maxLength={1000}
                />
              )}
              <div className="flex flex-wrap items-center gap-2">
                {suggestion?.raw ? (
                  <Button
                    type="button"
                    variant="link"
                    size="sm"
                    aria-label={`View source for ${field.label}`}
                    onClick={event => {
                      trigger.current = event.currentTarget;
                      setSelected(field.key);
                      if (suggestion.page) setPage(suggestion.page);
                      excerpt.current?.focus();
                    }}
                  >
                    View source
                  </Button>
                ) : (
                  <span className="text-sm text-muted-foreground">
                    {suggestion?.state === "ambiguous" ? "Conflicting values. Check the original." : "No suggestion. Check the original."}
                  </span>
                )}
                {!field.required && (
                  <Label className="flex items-center gap-2 font-normal">
                    <Checkbox name={`absent-${field.key}`} value="on" />
                    Absent from original
                  </Label>
                )}
              </div>
            </div>
          );
        })}
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={pending || retrying || (duplicates.length > 0 && !confirmed)}>
            {pending ? "Verifying…" : "Verify document"}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={pending || retrying}
            onClick={() => {
              if (window.confirm("Run extraction again? Unsaved field edits will be discarded.")) void retry();
            }}
          >
            {retrying ? "Queuing…" : "Re-extract fields"}
          </Button>
          {duplicates.length > 0 && (
            <Button
              type="button"
              variant="secondary"
              disabled={pending}
              onClick={() => void submit(
                "dismiss-duplicate",
                { duplicate_ids: duplicates.map(match => match.document_id) },
              )}
            >
              {pending ? "Dismissing…" : "Dismiss as duplicate"}
            </Button>
          )}
        </div>
      </form>
      {document.can_view_source && (
        <div className="flex flex-col gap-3 rounded-xl border border-border bg-background p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="m-0 text-lg font-semibold">
              {document.format === "pdf" ? "Original PDF" : "Original DOCX"}
            </h2>
            <OriginalLink href={source} format={document.format} />
          </div>
          <div className="platform-excerpt" ref={excerpt} tabIndex={-1}>
            {evidence ? (
              <div className="flex flex-col gap-2">
                <span className="text-xs font-semibold">{evidence.page ? `Page ${evidence.page}` : evidence.location}</span>
                <q>{evidence.raw}</q>
                <div>
                  <Button type="button" size="sm" variant="link" onClick={() => trigger.current?.focus()}>Back to field</Button>
                </div>
              </div>
            ) : (
              <p className="m-0 text-muted-foreground">Select a field’s source reference to check its evidence.</p>
            )}
          </div>
          {document.format === "pdf" && (
            <PdfPreview source={source} page={page} onPage={setPage} box={evidence?.page === page ? evidence.box : null} />
          )}
        </div>
      )}
    </div>
  );
}
