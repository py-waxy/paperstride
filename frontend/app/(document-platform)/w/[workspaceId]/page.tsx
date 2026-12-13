"use client";

import Link from "next/link";
import { useState } from "react";
import { Upload } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { isProcessing, type DocumentType, type Summary, type Workspace } from "@/lib/api/types";
import { useWorkspaceResource, useWorkspaceScope } from "@/features/workspace/scope";
import { isAccountingWorkspace } from "@/features/workspace/accounting";
import { AccountingInbox } from "@/features/documents/accounting-inbox";
import { DocumentStatus, Empty, ErrorNotice, Loading, WorkspacePageHeader } from "@/components/workspace";
import { cn } from "@/lib/utils";

const views = ["Needs action", "Processing", "All documents"] as const;
const hasActive = (results: Summary[]) => results.some(isProcessing);
function belongsTo(item: Summary, view: typeof views[number]) {
  if (view === "All documents") return true;
  if (view === "Processing") return isProcessing(item);
  return item.status === "needs_review" || item.status === "failed";
}

export default function WorkspaceInbox() {
  const { pagePath } = useWorkspaceScope();
  const { data: workspace, error } = useWorkspaceResource<Workspace>("");
  const types = useWorkspaceResource<DocumentType[]>("/types");
  if (error != null) return <ErrorNotice error={error} />;
  if (!workspace) return <Loading>Loading workspace…</Loading>;
  const accountingReady = workspace.name === "Accounting" || types.data != null || types.error != null;
  if (!accountingReady) return <Loading>Loading workspace…</Loading>;
  if (isAccountingWorkspace(workspace, types.data)) return <AccountingInbox />;
  const { can_review, can_submit, can_read_records, can_manage } = workspace.permissions;
  return (
    <div className="flex flex-col gap-5">
      <WorkspacePageHeader title="Document inbox" featured description="Track uploads and check extracted fields against their source.">
        {can_submit && (
          <Link href={pagePath + "/upload"} className={cn(buttonVariants())}>
            <Upload className="size-4" aria-hidden="true" />
            Upload documents
          </Link>
        )}
      </WorkspacePageHeader>
      {can_review || can_submit ? <DocumentQueue /> : (
        <Empty>
          {can_read_records ? <Link href={pagePath + "/records"}>Open verified records</Link> :
            can_manage ? <Link href={pagePath + "/settings"}>Manage document types</Link> : "Ask an organization owner for document access."}
        </Empty>
      )}
    </div>
  );
}

function DocumentQueue() {
  const { pagePath } = useWorkspaceScope();
  const { data, error, reload } = useWorkspaceResource<Summary[]>("/documents", hasActive);
  const [view, setView] = useState<typeof views[number]>("Needs action");
  const items = data?.filter(item => belongsTo(item, view));
  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border bg-background p-4" aria-label="Workspace documents">
      <h2 className="m-0 text-base font-semibold">Workspace documents</h2>
      <div className="platform-inbox-views flex flex-wrap gap-2" role="group" aria-label="Document filters">
        {views.map(option => (
          <Button
            key={option}
            type="button"
            variant={view === option ? "secondary" : "ghost"}
            aria-pressed={view === option}
            onClick={() => setView(option)}
          >
            {option}{data && <span className="numeric">{data.filter(item => belongsTo(item, option)).length}</span>}
          </Button>
        ))}
        <Button type="button" variant="link" onClick={reload}>Refresh</Button>
      </div>
      {error != null ? <ErrorNotice error={error} onRetry={reload} /> : !items ? <Loading>Loading documents…</Loading> :
        items.length === 0 ? <Empty>No documents in this view.</Empty> :
          items.map(item => (
            <div key={item.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-border py-3">
              <div className="inbox-document-text flex min-w-0 flex-col gap-1">
                <Link href={`${pagePath}/documents/${item.id}`}>{item.filename}</Link>
                <span className="text-sm text-muted-foreground">{new Date(item.created_at).toLocaleDateString()}</span>
              </div>
              <DocumentStatus status={item.status} label={item.status === "approved" ? "Verified" : undefined} />
            </div>
          ))}
      {data?.length === 100 && (
        <p className="m-0 text-sm text-muted-foreground">Showing the 100 most recent documents.</p>
      )}
    </section>
  );
}
