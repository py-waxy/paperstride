"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Check } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { api, jsonBody } from "@/lib/api/browser";
import { ApiError, type DocumentDetail, type FieldName, type Suggestion, type Summary } from "@/lib/api/types";
import { DocumentStatus, ErrorNotice, invoiceFields, Loading, OriginalLink, WorkspaceInput, WorkspacePageHeader } from "@/components/workspace";
import { useWorkspaceResource, useWorkspaceScope } from "@/features/workspace/scope";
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

  return (
    <aside className={`${styles.queue} flex flex-col gap-2`} aria-labelledby="review-queue-title">
      <h2 className="m-0 text-base font-semibold" id="review-queue-title">Review queue</h2>
      <nav aria-labelledby="review-queue-title" className={styles.queueNavigation}>
        <ul>{files.map(file => {
          const href = pagePath + "/documents/" + file.id;
          return (
            <li key={file.id}>
              {file.id === document.id ?
                <span aria-current="page">{file.filename}</span> :
                <Link href={href} onNavigate={event => onNavigate(event, href)}>{file.filename}</Link>}
            </li>
          );
        })}</ul>
      </nav>
      {error != null && <Button type="button" size="sm" variant="link" onClick={reload}>Retry loading queue</Button>}
    </aside>
  );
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
    return (
      <div key={name} className={`${styles.field} flex flex-col gap-1`} data-selected={evidence === name ? "true" : undefined}>
        <WorkspaceInput
          id={name}
          name={name}
          label={label}
          type={type}
          description={hint}
          defaultValue={suggestion.value ?? ""}
          required={name !== "due_date"}
          disabled={busy}
          inputMode={name === "invoice_total" ? "decimal" : undefined}
          pattern={name === "currency" ? "[A-Za-z]{3}" : name === "invoice_total" ? "-?[0-9]{1,14}(\\.[0-9]{1,4})?" : undefined}
          maxLength={name === "currency" ? 3 : name === "vendor" ? 200 : name === "invoice_number" ? 120 : undefined}
        />
        {document.can_view_source && (suggestion.page != null || suggestion.location != null) && (
          <div className={styles.fieldEvidence}>
            <Button
              type="button"
              size="sm"
              variant="link"
              aria-label={"View " + label.toLowerCase() + " evidence"}
              aria-current={evidence === name ? "true" : undefined}
              aria-controls="review-source"
              onClick={event => showEvidence(name, event.currentTarget)}
            >
              {suggestion.location ?? "Page " + suggestion.page}
            </Button>
          </div>
        )}
        {name === "due_date" && needsAttention(name) && (
          <label className={styles.confirmation}>
            <input name="due_date_absent" type="checkbox" disabled={busy} /> No due date on the original
          </label>
        )}
      </div>
    );
  }

  return (
    <div className={`${styles.review} flex flex-col gap-6`}>
      <div className="flex flex-col gap-2">
        <div>
          <Link className={styles.back} href={pagePath + reviewQueuePath} onNavigate={event => navigate(event, pagePath + reviewQueuePath)}>
            ← Back to review queue
          </Link>
        </div>
        <WorkspacePageHeader
          title={document.filename}
          headingRef={title}
          headingTabIndex={-1}
          headingClassName={styles.title}
        >
          <div className="flex flex-wrap items-center gap-3">
            <DocumentStatus status={document.status} />
            {attention.length > 0 && (
              <Button type="button" size="sm" variant="secondary" disabled={busy} onClick={reprocess}>
                {retrying ? "Queuing…" : "Re-extract fields"}
              </Button>
            )}
          </div>
        </WorkspacePageHeader>
      </div>
      {retryError != null && <ErrorNotice error={retryError} />}
      <div className={styles.desk}>
        <ReviewQueue document={document} onNavigate={navigate} />
        <form ref={form} className={styles.panel} onSubmit={save} aria-labelledby="review-fields-title">
          <div className="flex flex-col gap-5">
            <h2 className="m-0 text-lg font-semibold" id="review-fields-title">Review invoice fields</h2>
            {duplicates.length > 0 && (
              <Alert aria-live="polite">
                <h3 className="m-0 text-sm font-medium">Possible duplicate</h3>
                <AlertDescription>
                  <ul className={styles.matches}>{duplicates.map(match => {
                    const href = `${pagePath}/${match.approved ? "data/invoices" : "documents"}/${match.document_id}`;
                    return (
                      <li key={match.document_id}>
                        <Link href={href} onNavigate={event => navigate(event, href)}>{match.filename}</Link>
                        <span>{match.reason === "identical_file" ? "Identical file" : "Same vendor and invoice number"}</span>
                      </li>
                    );
                  })}</ul>
                </AlertDescription>
              </Alert>
            )}
            {attention.length > 0 && (
              <section className={`${styles.attention} flex flex-col gap-2`} aria-labelledby="review-attention-title">
                <h3 className="m-0 text-base font-semibold" id="review-attention-title">Needs attention</h3>
                {attention.map(renderField)}
              </section>
            )}
            {ready.length > 0 && <div className="flex flex-col gap-2">{ready.map(renderField)}</div>}
            {error != null && <ErrorNotice error={error} />}
            <div className={`${styles.actions} flex flex-wrap gap-2`}>
              <Button type="submit" disabled={busy}>
                <Check className="size-4" aria-hidden="true" />
                {submitting === "approve" ? "Approving…" : duplicates.length ? "Confirm distinct and approve" : "Approve invoice"}
              </Button>
              {duplicates.length > 0 && (
                <Button type="submit" value="dismiss-duplicate" variant="secondary" formNoValidate disabled={busy}>
                  {submitting === "dismiss-duplicate" ? "Dismissing…" : "Dismiss as duplicate"}
                </Button>
              )}
            </div>
          </div>
        </form>
        {document.can_view_source && (
          <section className={`${styles.panel} flex flex-col gap-3`} aria-labelledby="review-source-title">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="m-0 text-lg font-semibold" id="review-source-title">
                {format === "pdf" ? "Original PDF" : "Original DOCX"}
              </h2>
              <OriginalLink href={source} format={format} />
            </div>
            <div
              className={styles.excerpt}
              data-selected={selected ? "true" : undefined}
              id="review-source"
              tabIndex={-1}
              ref={original}
              role="region"
              aria-label={selectedLabel ? selectedLabel + " source evidence" : "Source evidence"}
            >
              {selected ? (
                <>
                  <div role="status" className="source-evidence">
                    <span className="text-xs font-semibold">{selected.location ?? "Page " + selected.page} evidence</span>
                    <q>{selected.raw}</q>
                  </div>
                  <Button type="button" size="sm" variant="link" onClick={() => evidenceTrigger.current?.focus()}>
                    Back to {selectedLabel?.toLowerCase()}
                  </Button>
                </>
              ) : (
                <p className="m-0 text-muted-foreground">Select a field’s source reference to see its evidence.</p>
              )}
            </div>
            {format === "pdf" && (
              <PdfPreview source={source} page={page} onPage={setPage} box={selected && selected.page === page ? selected.box : null} />
            )}
          </section>
        )}
      </div>
      <Dialog open={!!pendingAction} onOpenChange={open => { if (!open) setPendingAction(undefined); }}>
        <DialogContent className="workspace-dialog">
          <DialogHeader>
            <DialogTitle>{isReprocessing ? "Re-extract fields?" : "Leave without saving?"}</DialogTitle>
            <DialogDescription>Edits on this invoice will be lost.</DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button type="button" variant="secondary" onClick={() => setPendingAction(undefined)}>Keep reviewing</Button>
            <Button
              type="button"
              variant="destructive"
              onClick={() => {
                if (pendingAction?.type === "navigate") router.push(pendingAction.href);
                if (isReprocessing) void onRetry();
                setPendingAction(undefined);
              }}
            >
              {isReprocessing ? "Discard edits and re-extract" : "Discard edits"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
