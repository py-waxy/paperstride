"use client";

import { Button, Checkbox, Column, Feedback, Heading, Row, SmartLink, Text } from "@once-ui-system/core";
import dynamic from "next/dynamic";
import { useRef, useState, type FormEvent } from "react";
import { api, ApiError, jsonBody, type DocumentDetail } from "../workspace-api";
import { useWorkspaceScope } from "../workspace-scope";
import { ErrorNotice, Loading, OriginalLink, WorkspaceInput } from "../workspace-components";

const PdfPreview = dynamic(() => import("../(workspace)/documents/[id]/pdf-preview"), {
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

  if (document.record) return <Column as="section" border radius="l" padding="20" gap="16" background="page">
    <Row horizontal="between" gap="8" wrap>
      <Heading as="h2" textVariant="heading-strong-m">Verified record</Heading>
      {document.can_view_source && <OriginalLink href={source} format={document.format} />}
    </Row>
    <dl className="platform-record">
      {fields.map(field => <div key={field.key}><dt>{field.label}</dt><dd>{document.record?.[field.key] ?? "Absent"}</dd></div>)}
    </dl>
  </Column>;

  return <div className="platform-review">
    <form className="platform-form" onSubmit={save}>
      <Heading as="h2" textVariant="heading-strong-m">Verify extracted fields</Heading>
      {document.extraction_notice && <Feedback tone="warning" title={document.extraction_notice} />}
      {error != null && <ErrorNotice error={error} />}
      {duplicates.length > 0 && <Column gap="8">
        <Feedback tone="warning" title="Identical files in this workspace">
          {duplicates.map(match => <SmartLink key={match.document_id} href={`${pagePath}/documents/${match.document_id}`}>{match.filename}</SmartLink>)}
        </Feedback>
        <Checkbox checked={confirmed} onCheckedChange={setConfirmed} label="I reviewed the matches and this record is distinct" />
      </Column>}
      {ordered.map(field => {
        const suggestion = suggestions?.[field.key];
        const initial = suggestion?.value ?? "";
        const id = `review-${field.key}`;
        return <Column key={field.key} gap="8" borderTop paddingTop="12">
          {field.kind === "choice" || field.kind === "boolean" ? <label htmlFor={id}>{field.label}
            <select id={id} name={field.key} defaultValue={initial} required={field.required}>
              <option value="">Choose a value</option>
              {(field.kind === "boolean" ? ["true", "false"] : field.choices).map(choice => <option key={choice}>{choice}</option>)}
            </select>
          </label> : <WorkspaceInput id={id} name={field.key} label={field.label}
            type={field.kind === "date" ? "date" : "text"} inputMode={field.kind === "decimal" ? "decimal" : undefined}
            required={field.required} defaultValue={initial} maxLength={1000} />}
          <Row gap="8" vertical="center" wrap>
            {suggestion?.raw ? <Button type="button" variant="link" size="s" aria-label={`View source for ${field.label}`}
              onClick={event => {
                trigger.current = event.currentTarget;
                setSelected(field.key);
                if (suggestion.page) setPage(suggestion.page);
                excerpt.current?.focus();
              }}>View source</Button> : <Text textVariant="body-default-s" onBackground="neutral-medium">
                {suggestion?.state === "ambiguous" ? "Conflicting values. Check the original." : "No suggestion. Check the original."}
              </Text>}
            {!field.required && <Checkbox name={`absent-${field.key}`} label="Absent from original" />}
          </Row>
        </Column>;
      })}
      <Row gap="8" wrap>
        <Button type="submit" loading={pending} disabled={retrying || (duplicates.length > 0 && !confirmed)}>Verify document</Button>
        <Button type="button" variant="secondary" disabled={pending || retrying}
          onClick={() => { if (window.confirm("Run extraction again? Unsaved field edits will be discarded.")) void retry(); }}>
          {retrying ? "Queuing…" : "Re-extract fields"}
        </Button>
        {duplicates.length > 0 && <Button type="button" variant="secondary" loading={pending} onClick={() => void submit(
          "dismiss-duplicate", { duplicate_ids: duplicates.map(match => match.document_id) },
        )}>Dismiss as duplicate</Button>}
      </Row>
    </form>
    {document.can_view_source && <Column border radius="l" background="page" padding="16" gap="12">
      <Row horizontal="between" vertical="center" wrap gap="8">
        <Heading as="h2" textVariant="heading-strong-m">{document.format === "pdf" ? "Original PDF" : "Original DOCX"}</Heading>
        <OriginalLink href={source} format={document.format} />
      </Row>
      <div className="platform-excerpt" ref={excerpt} tabIndex={-1}>
        {evidence ? <Column gap="8">
          <Text textVariant="label-strong-s">{evidence.page ? `Page ${evidence.page}` : evidence.location}</Text>
          <q>{evidence.raw}</q>
          <Row><Button type="button" size="s" variant="link" onClick={() => trigger.current?.focus()}>Back to field</Button></Row>
        </Column> : <Text onBackground="neutral-medium">Select a field’s source reference to check its evidence.</Text>}
      </div>
      {document.format === "pdf" && <PdfPreview source={source} page={page} onPage={setPage} box={evidence?.page === page ? evidence.box : null} />}
    </Column>}
  </div>;
}
