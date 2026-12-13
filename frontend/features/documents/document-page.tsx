"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Alert, AlertAction, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { api } from "@/lib/api/browser";
import { isProcessing, type DocumentDetail } from "@/lib/api/types";
import { useWorkspaceResource, useWorkspaceScope } from "@/features/workspace/scope";
import { DocumentReview } from "@/features/documents/document-review";
import { DocumentStatus, ErrorNotice, Loading, WorkspacePageHeader } from "@/components/workspace";
import { ReviewDesk } from "@/features/documents/review-desk";
import { cn } from "@/lib/utils";

export function DocumentPage() {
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
    return (
      <div className="flex flex-col gap-5">
        <Link href={pagePath}>Back to workspace</Link>
        <WorkspacePageHeader title={data.filename} description={data.document_type.name}>
          <DocumentStatus status={data.status} label={data.record ? "Verified" : undefined} />
        </WorkspacePageHeader>
        {retryError != null && <ErrorNotice error={retryError} />}
        <DocumentReview key={`${id}:${data.revision}`} document={data} reload={reload} retry={retry} retrying={retrying} />
      </div>
    );
  }
  if (data.can_review && data.suggestions) {
    return (
      <ReviewDesk
        key={id}
        document={data}
        suggestions={data.suggestions}
        onSaved={reload}
        onRetry={retry}
        retrying={retrying}
        retryError={retryError}
      />
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div><Link href={pagePath}>Back to inbox</Link></div>
      <WorkspacePageHeader title={data.filename}>
        <DocumentStatus status={data.status} />
      </WorkspacePageHeader>
      {isProcessing(data) && <Loading>Processing this invoice. This page updates automatically.</Loading>}
      {data.status === "failed" && (
        <Alert variant="destructive">
          <AlertTitle>{data.error ?? "Processing failed."}</AlertTitle>
          <AlertAction>
            {data.can_retry ? (
              <Button type="button" variant="secondary" disabled={retrying} onClick={() => void retry()}>
                {retrying ? "Queuing…" : "Retry processing"}
              </Button>
            ) : (
              <Link
                href={pagePath + "/upload"}
                className={cn(buttonVariants({ variant: "secondary" }))}
              >
                Upload a replacement
              </Link>
            )}
          </AlertAction>
        </Alert>
      )}
      {retryError != null && <ErrorNotice error={retryError} />}
      {data.status === "needs_review" && !data.can_review && (
        <Alert role="status">
          <AlertTitle>Ready for a reviewer to check.</AlertTitle>
        </Alert>
      )}
    </div>
  );
}
