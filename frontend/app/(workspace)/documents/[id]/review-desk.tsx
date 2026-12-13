"use client";

import { Button, Column, Dialog, Feedback, Heading, Row, Text } from "@once-ui-system/core";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { api, ApiError, jsonBody, type DocumentDetail, type FieldName, type Suggestion, type Summary } from "../../../workspace-api";
import { DocumentStatus, ErrorNotice, invoiceFields, Loading, OriginalLink, WorkspaceInput } from "../../../workspace-components";
import { useWorkspaceResource, useWorkspaceScope } from "../../../workspace-scope";
import styles from "./review-desk.module.css";

const PdfPreview = dynamic(() => import("./pdf-preview"), { ssr: false, loading: () => <Loading>Loading PDF preview…</Loading> });
const reviewQueuePath = "/documents?status=needs_review";
type ReviewNavigation = (event: { preventDefault: () => void }, href: string) => void;
type PendingAction = { type: "navigate"; href: string } | { type: "reprocess" };

function ReviewQueue({ document, onNavigate }: { document: DocumentDetail; onNavigate: ReviewNavigation }) {
  const { pagePath } = useWorkspaceScope();
  const { data, error, reload } = useWorkspaceResource<Summary[]>(reviewQueuePath);
  const position = data?.findIndex(file => file.id === document.id) ?? -1;
  const start = Math.max(0, Math.min(position - 2, (data?.length ?? 0) - 5));
  const files = position < 0 ? [document, ...(data ?? []).slice(0, 4)] : data?.slice(start, start + 5) ?? [];

  return <Column as="aside" className={styles.queue} gap="8" aria-labelledby="review-queue-title">
    <Heading as="h2" textVariant="heading-strong-s" id="review-queue-title">Review queue</Heading>
    <nav aria-labelledby="review-queue-title" className={styles.queueNavigation}>
      <ul>{files.map(file => {
        const href = pagePath + "/documents/" + file.id;
        return <li key={file.id}>{file.id === document.id ?
          <span aria-current="page">{file.filename}</span> :
          <Link href={href} onNavigate={event => onNavigate(event, href)}>{file.filename}</Link>}</li>;
      })}</ul>
    </nav>
    {error != null && <Button type="button" size="s" variant="link" onClick={reload}>Retry loading queue</Button>}
  </Column>;
}

export function ReviewDesk({ document, suggestions, onSaved, onRetry, retrying, retryError }: {
  document: DocumentDetail;
  suggestions: Record<FieldName, Suggestion>;
  onSaved: () => void;
  onRetry: () => Promise<void>;
  retrying: boolean;
  retryError: unknown;
}) {
  const { id, format } = document;
  const router = useRouter();
  const { apiPath, pagePath } = useWorkspaceScope();
  const [duplicates, setDuplicates] = useState(document.duplicates);
  const [evidence, setEvidence] = useState<FieldName>();
  const [page, setPage] = useState(1);
  const [submitting, setSubmitting] = useState<"approve" | "dismiss-duplicate">();
  const [error, setError] = useState<unknown>();
  const [pendingAction, setPendingAction] = useState<PendingAction>();
  const form = useRef<HTMLFormElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const original = useRef<HTMLDivElement>(null);
  const evidenceTrigger = useRef<HTMLElement>(null);
  const source = "/api" + apiPath + "/documents/" + id + "/source";
  const selected = evidence && suggestions[evidence];
  const selectedLabel = invoiceFields.find(field => field.name === evidence)?.label;
  const needsAttention = (name: FieldName) => suggestions[name].state === "missing" || suggestions[name].state === "ambiguous";
  const attention = invoiceFields.filter(field => needsAttention(field.name));
  const ready = invoiceFields.filter(field => !needsAttention(field.name));
  const busy = !!submitting || retrying;
  const isReprocessing = pendingAction?.type === "reprocess";

  useEffect(() => {
    title.current?.focus();
  }, []);

  function showEvidence(name: FieldName, trigger: HTMLElement) {
    setEvidence(name);
    evidenceTrigger.current = trigger;
    const sourcePage = suggestions[name].page;
    if (sourcePage !== null) setPage(sourcePage);
    original.current?.focus();
  }

  function hasEdits() {
    if (!form.current) return false;
    const input = new FormData(form.current);
    return input.has("due_date_absent") || invoiceFields.some(({ name }) => input.get(name) !== (suggestions[name].value ?? ""));
  }

  function navigate(event: { preventDefault: () => void }, href: string) {
    if (busy) {
      event.preventDefault();
    } else if (hasEdits()) {
      event.preventDefault();
      setPendingAction({ type: "navigate", href });
    }
  }

  function reprocess() {
    if (hasEdits()) setPendingAction({ type: "reprocess" });
    else void onRetry();
  }

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const submitter = (event.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const action = submitter?.value === "dismiss-duplicate" ? "dismiss-duplicate" : "approve";
    const input = new FormData(event.currentTarget);
    const values = Object.fromEntries(invoiceFields.map(({ name }) => [name, String(input.get(name) ?? "").trim()]));
    const duplicate_ids = duplicates.map(match => match.document_id);
    const payload = action === "approve" ? {
      ...values, due_date: values.due_date || null, currency: values.currency.toUpperCase(),
      due_date_absent: input.has("due_date_absent"), duplicate_ids,
    } : {
      duplicate_ids, vendor: values.vendor || null, invoice_number: values.invoice_number || null,
    };
    setSubmitting(action);
    setError(undefined);
    try {
      await api(apiPath + "/documents/" + id + "/" + action, jsonBody(payload));
      onSaved();
    } catch (failure) {
      setError(failure);
      if (failure instanceof ApiError && failure.duplicates) setDuplicates(failure.duplicates);
      setSubmitting(undefined);
    }
  }

  function renderField({ name, label, type }: typeof invoiceFields[number]) {
    const suggestion = suggestions[name];
    const hint = suggestion.state === "ambiguous" ? "Check the value against the source." :
      suggestion.state === "missing" ? name === "due_date" ? "Enter the date or confirm it is absent." :
        "Enter the value from the source." : name === "due_date" ? "Leave blank if absent." : undefined;
    return <Column key={name} gap="4" className={styles.field} data-selected={evidence === name ? "true" : undefined}>
      <WorkspaceInput id={name} name={name} label={label} type={type} size="xs" description={hint}
        defaultValue={suggestion.value ?? ""} required={name !== "due_date"} disabled={busy}
        inputMode={name === "invoice_total" ? "decimal" : undefined}
        pattern={name === "currency" ? "[A-Za-z]{3}" : name === "invoice_total" ? "-?[0-9]{1,14}(\\.[0-9]{1,4})?" : undefined}
        maxLength={name === "currency" ? 3 : name === "vendor" ? 200 : name === "invoice_number" ? 120 : undefined} />
      {document.can_view_source && (suggestion.page != null || suggestion.location != null) && <div className={styles.fieldEvidence}>
        <Button type="button" size="s" variant="link" aria-label={"View " + label.toLowerCase() + " evidence"}
          aria-current={evidence === name ? "true" : undefined} aria-controls="review-source" onClick={event => showEvidence(name, event.currentTarget)}>
          {suggestion.location ?? "Page " + suggestion.page}
        </Button>
      </div>}
      {name === "due_date" && needsAttention(name) && <label className={styles.confirmation}>
        <input name="due_date_absent" type="checkbox" disabled={busy} /> No due date on the original
      </label>}
    </Column>;
  }

  return <Column gap="24" className={styles.review}>
    <Column gap="8">
      <div><Link className={styles.back} href={pagePath + reviewQueuePath} onNavigate={event => navigate(event, pagePath + reviewQueuePath)}>← Back to review queue</Link></div>
      <Row className="workspace-page-heading" vertical="center" horizontal="between" wrap gap="12">
        <Heading as="h1" textVariant="display-strong-s" className={styles.title} ref={title} tabIndex={-1}>{document.filename}</Heading>
        <Row vertical="center" gap="12" wrap>
          <DocumentStatus status={document.status} />
          {attention.length > 0 && <Button type="button" size="s" variant="secondary" disabled={busy} onClick={reprocess}>
            {retrying ? "Queuing…" : "Re-extract fields"}
          </Button>}
        </Row>
      </Row>
    </Column>
    {retryError != null && <ErrorNotice error={retryError} />}
    <div className={styles.desk}>
      <ReviewQueue document={document} onNavigate={navigate} />
      <form ref={form} className={styles.panel} onSubmit={save} aria-labelledby="review-fields-title">
        <Column gap="20">
          <Heading as="h2" id="review-fields-title" textVariant="heading-strong-m">Review invoice fields</Heading>
          {duplicates.length > 0 && <Feedback tone="warning" title="Possible duplicate" aria-live="polite">
            <ul className={styles.matches}>{duplicates.map(match => {
              const href = pagePath + "/" + (match.approved && !pagePath ? "data/invoices" : "documents") + "/" + match.document_id;
              return <li key={match.document_id}>
                <Link href={href} onNavigate={event => navigate(event, href)}>{match.filename}</Link>
                <Text as="span">{match.reason === "identical_file" ? "Identical file" : "Same vendor and invoice number"}</Text>
              </li>;
            })}</ul>
          </Feedback>}
          {attention.length > 0 && <Column as="section" className={styles.attention} gap="8" aria-labelledby="review-attention-title">
            <Heading as="h3" textVariant="heading-strong-s" id="review-attention-title">Needs attention</Heading>
            {attention.map(renderField)}
          </Column>}
          {ready.length > 0 && <Column gap="8">{ready.map(renderField)}</Column>}
          {error != null && <ErrorNotice error={error} />}
          <Row className={styles.actions} gap="8" wrap>
            <Button type="submit" prefixIcon="check" disabled={busy} loading={submitting === "approve"}>
              {submitting === "approve" ? "Approving…" : duplicates.length ? "Confirm distinct and approve" : "Approve invoice"}
            </Button>
            {duplicates.length > 0 && <Button type="submit" value="dismiss-duplicate" variant="secondary" tone="warning"
              formNoValidate disabled={busy} loading={submitting === "dismiss-duplicate"}>
              {submitting === "dismiss-duplicate" ? "Dismissing…" : "Dismiss as duplicate"}
            </Button>}
          </Row>
        </Column>
      </form>
      {document.can_view_source && <Column as="section" className={styles.panel} gap="12" aria-labelledby="review-source-title">
        <Row vertical="center" horizontal="between" wrap gap="8">
          <Heading as="h2" textVariant="heading-strong-m" id="review-source-title">{format === "pdf" ? "Original PDF" : "Original DOCX"}</Heading>
          <OriginalLink href={source} format={format} />
        </Row>
        <div className={styles.excerpt} data-selected={selected ? "true" : undefined} id="review-source" tabIndex={-1} ref={original}
          role="region" aria-label={selectedLabel ? selectedLabel + " source evidence" : "Source evidence"}>
          {selected ? <>
            <div role="status" className="source-evidence">
              <Text textVariant="label-strong-s">{selected.location ?? "Page " + selected.page} evidence</Text>
              <q>{selected.raw}</q>
            </div>
            <Button type="button" size="s" variant="link" onClick={() => evidenceTrigger.current?.focus()}>
              Back to {selectedLabel?.toLowerCase()}
            </Button>
          </> : <Text onBackground="neutral-medium">Select a field’s source reference to see its evidence.</Text>}
        </div>
        {format === "pdf" && <PdfPreview source={source} page={page} onPage={setPage} box={selected && selected.page === page ? selected.box : null} />}
      </Column>}
    </div>
    <Dialog open={!!pendingAction} onClose={() => setPendingAction(undefined)}
      theme="dark" background="surface" className="workspace-dialog"
      title={isReprocessing ? "Re-extract fields?" : "Leave without saving?"}
      description="Edits on this invoice will be lost." footer={<Row fillWidth horizontal="end" gap="8" wrap>
        <Button type="button" variant="secondary" onClick={() => setPendingAction(undefined)}>Keep reviewing</Button>
        <Button type="button" tone="danger" onClick={() => {
          if (pendingAction?.type === "navigate") router.push(pendingAction.href);
          if (isReprocessing) void onRetry();
          setPendingAction(undefined);
        }}>{isReprocessing ? "Discard edits and re-extract" : "Discard edits"}</Button>
      </Row>} />
  </Column>;
}
