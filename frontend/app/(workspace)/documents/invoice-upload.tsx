"use client";

import { useRouter } from "next/navigation";
import { useId, useRef, useState, type FormEvent } from "react";
import { Button, Column, Heading, Icon, Row, SmartLink, Text } from "@once-ui-system/core";
import { api, errorMessage, isProcessing, type Summary } from "../../workspace-api";
import { DocumentStatus, ErrorNotice } from "../../workspace-components";

import { useWorkspaceResource, useWorkspaceScope } from "../../workspace-scope";

type SelectedFile = {
  id: number;
  file: File;
  state: "ready" | "uploading" | "failed" | "uploaded";
  message?: string;
  submission?: Summary;
};

function UploadedFile({ submission, chooseReplacement, onRetry }: {
  submission: Summary; chooseReplacement: () => void; onRetry?: () => void;
}) {
  const { apiPath, pagePath } = useWorkspaceScope();
  const { data, error, reload } = useWorkspaceResource<Summary>(`/documents/${submission.id}`, isProcessing);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<unknown>();
  const document = data ?? submission;

  async function retry() {
    setRetrying(true);
    setRetryError(undefined);
    try {
      await api(`${apiPath}/documents/${document.id}/retry`, { method: "POST" });
      reload();
      onRetry?.();
    } catch (failure) {
      setRetryError(failure);
    } finally {
      setRetrying(false);
    }
  }

  return <Column gap="8">
    <div className="file-actions">
      <DocumentStatus status={document.status} />
      <SmartLink href={`${pagePath}/documents/${document.id}`} aria-label={`Open ${document.filename}`}>Open document</SmartLink>
    </div>
    {document.error && <Text textVariant="body-default-s" onBackground="danger-strong">{document.error}</Text>}
    {document.status === "failed" && (document.can_retry ?
      <Button type="button" variant="secondary" size="s" loading={retrying} onClick={() => void retry()}>
        {retrying ? "Queuing…" : "Retry processing"}
      </Button> : <Button type="button" variant="secondary" size="s" onClick={chooseReplacement}>Choose a replacement</Button>)}
    {error != null && <ErrorNotice error={error} onRetry={reload} />}
    {retryError != null && <ErrorNotice error={retryError} />}
  </Column>;
}

function validationMessage(file: File) {
  if (!/\.(pdf|docx)$/i.test(file.name)) return "Choose a PDF or Word DOCX replacement.";
  if (file.size > 10 * 1024 * 1024) return "Choose a file no larger than 10 MiB.";
}

export function InvoiceUpload({ compact = false, onUploaded, typeVersion }: { compact?: boolean; onUploaded?: () => void; typeVersion?: string }) {
  const { apiPath, pagePath } = useWorkspaceScope();
  const [items, setItems] = useState<SelectedFile[]>([]);
  const [dragging, setDragging] = useState(false);
  const [sending, setSending] = useState(false);
  const nextId = useRef(0);
  const picker = useRef<HTMLInputElement>(null);
  const pickerId = useId();
  const limitsId = useId();
  const router = useRouter();
  const ready = items.filter(item => item.state === "ready");

  function choose(files: FileList | null) {
    if (!files?.length) return;
    const selected = Array.from(files, (file): SelectedFile => {
      const message = validationMessage(file);
      return { file, id: nextId.current++, state: message ? "failed" : "ready", message };
    });
    setItems(current => [...current, ...selected]);
  }

  function update(id: number, changes: Partial<SelectedFile>) {
    setItems(current => current.map(item => item.id === id ? { ...item, ...changes } : item));
  }

  async function upload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ready.length || sending) return;
    setSending(true);
    let uploaded = false;
    for (const item of ready) {
      update(item.id, { state: "uploading" });
      const body = new FormData();
      body.append("file", item.file);
      if (typeVersion) body.append("type_version_id", typeVersion);
      try {
        const submission = await api<Summary>(apiPath + "/documents", { method: "POST", body });
        uploaded = true;
        update(item.id, { state: "uploaded", submission });
        if (items.length === 1) {
          router.push(`${pagePath}/documents/${submission.id}`);
          return;
        }
      } catch (failure) {
        update(item.id, { state: "failed", message: errorMessage(failure) });
      }
    }
    setSending(false);
    if (uploaded) onUploaded?.();
  }

  return <form className="upload-form" onSubmit={upload}>
    <Column gap="16" background="page" border radius="l" padding="16">
      {compact && <Heading as="h2" textVariant="heading-strong-s">Batch upload</Heading>}
      <Column className="dropzone" background="page" radius="m" gap="12"
        horizontal="center" align="center" padding={compact ? "16" : "32"} data-dragging={dragging}
        onDragOver={event => { event.preventDefault(); if (!sending) setDragging(true); }}
        onDragLeave={event => {
          if (!(event.relatedTarget instanceof Node) || !event.currentTarget.contains(event.relatedTarget)) setDragging(false);
        }}
        onDrop={event => { event.preventDefault(); setDragging(false); if (!sending) choose(event.dataTransfer.files); }}>
        <Row width="40" height="40" center background="brand-alpha-weak" radius="m" aria-hidden="true">
          <Icon name="upload" size="s" onBackground="brand-strong" />
        </Row>
        <Text as="span" textVariant="body-default-s" onBackground="neutral-medium" id={limitsId}>
          {compact ? "Drop PDFs or DOCX files here. Up to 10 MiB each." :
            "Drop PDFs or Word DOCX files here. Each file can be up to 10 MiB. PDFs can have up to 25 pages."}
        </Text>
        <label htmlFor={pickerId}>Choose invoice files</label>
        <input id={pickerId} type="file" multiple ref={picker} aria-describedby={limitsId} accept=".pdf,.docx" disabled={sending}
          onChange={event => { choose(event.target.files); event.target.value = ""; }} />
      </Column>
      {items.length > 0 && <ul className="upload-files" aria-label="Selected files">
        {items.map(item => <Column as="li" key={item.id} className="upload-file" aria-live="polite" gap="8">
          <Text as="strong" className="file-selection" textVariant="body-strong-s">{item.file.name}</Text>
          {item.submission ? <UploadedFile submission={item.submission} chooseReplacement={() => picker.current?.click()} onRetry={onUploaded} /> :
            item.state === "failed" ? <>
              <DocumentStatus status="failed" />
              <Text textVariant="body-default-s" onBackground="danger-strong">{item.message}</Text>
            </> :
              <div className="file-actions">
                <Text textVariant="body-default-s" onBackground="neutral-medium">{item.state === "ready" ? "Ready to upload" : "Uploading…"}</Text>
                {!sending && <Button type="button" variant="link" size="s" aria-label={`Remove ${item.file.name}`}
                  onClick={() => setItems(current => current.filter(file => file.id !== item.id))}>Remove</Button>}
              </div>}
        </Column>)}
      </ul>}
      {(!compact || ready.length > 0 || sending) && <Button type="submit" disabled={!ready.length || sending} loading={sending}>
        {sending ? "Uploading…" : ready.length > 1 ? `Upload ${ready.length} files` : typeVersion ? "Upload document" : "Upload invoice"}
      </Button>}
    </Column>
  </form>;
}
