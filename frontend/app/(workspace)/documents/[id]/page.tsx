"use client";

import Link from "next/link";
import { Button, Column, Feedback } from "@once-ui-system/core";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, isProcessing, type DocumentDetail } from "../../../workspace-api";
import { useWorkspaceResource, useWorkspaceScope } from "../../../workspace-scope";
import { DocumentReview } from "../../../platform/document-review";
import { DocumentStatus, ErrorNotice, Loading, WorkspacePageHeader } from "../../../workspace-components";
import { ReviewDesk } from "./review-desk";

export default function DocumentPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { pagePath, apiPath } = useWorkspaceScope();
  const { data, error, reload } = useWorkspaceResource<DocumentDetail>(`/documents/${encodeURIComponent(id)}`, isProcessing);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<unknown>();
  const approvedId = data?.invoice?.document_id;

  useEffect(() => {
    if (approvedId) router.replace(`${pagePath}/data/invoices/${approvedId}`);
  }, [approvedId, pagePath, router]);

  async function retry() {
    setRetrying(true);
    setRetryError(undefined);
    try {
      await api(`${apiPath}/documents/${id}/retry`, { method: "POST" });
      reload();
    } catch (failure) {
      setRetryError(failure);
    } finally {
      setRetrying(false);
    }
  }

  if (error != null) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Loading>Loading document…</Loading>;
  if (approvedId) return <Loading>Opening approved invoice…</Loading>;

  if (data.document_type?.kind === "custom" && (data.can_review || data.record)) {
    return <Column gap="20">
      <Link href={pagePath}>Back to workspace</Link>
      <WorkspacePageHeader title={data.filename} description={data.document_type.name}>
        <DocumentStatus status={data.status} label={data.record ? "Verified" : undefined} />
      </WorkspacePageHeader>
      {retryError != null && <ErrorNotice error={retryError} />}
      <DocumentReview key={`${id}:${data.revision}`} document={data} reload={reload} retry={retry} retrying={retrying} />
    </Column>;
  }
  if (data.can_review && data.suggestions) {
    return <ReviewDesk key={id} document={data} suggestions={data.suggestions} onSaved={reload}
      onRetry={retry} retrying={retrying} retryError={retryError} />;
  }

  return <Column gap="20">
    <div><Link href={pagePath || "/documents"}>Back to inbox</Link></div>
    <WorkspacePageHeader title={data.filename}>
      <DocumentStatus status={data.status} />
    </WorkspacePageHeader>
    {isProcessing(data) && <Loading>Processing this invoice. This page updates automatically.</Loading>}
    {data.status === "failed" && <Feedback tone="danger" role="alert" title={data.error ?? "Processing failed."}>
      {data.can_retry ? <Button type="button" variant="secondary" loading={retrying} onClick={() => void retry()}>
        {retrying ? "Queuing…" : "Retry processing"}
      </Button> : <Button href={pagePath ? pagePath + "/upload" : "/documents/new"} variant="secondary">Upload a replacement</Button>}
    </Feedback>}
    {retryError != null && <ErrorNotice error={retryError} />}
    {data.status === "needs_review" && !data.can_review && <Feedback role="status" tone="info" title="Ready for a reviewer to check." />}
  </Column>;
}
