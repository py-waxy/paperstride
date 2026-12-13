"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import {
  ArrowRight,
  ClipboardList,
  Clock3,
  FileText,
  TriangleAlert,
  Upload,
} from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { isProcessing, type DocumentType, type Invoice, type Summary, type Workspace } from "@/lib/api/types";
import { DocumentStatus, Empty, ErrorNotice, Loading, statusLabels, WorkspacePageHeader } from "@/components/workspace";
import { useWorkspaceResource, useWorkspaceScope } from "@/features/workspace/scope";
import { InvoiceUpload } from "@/features/documents/upload";
import { cn } from "@/lib/utils";

const uploadedDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const hasActiveDocuments = (documents: Summary[]) => documents.some(isProcessing);

function inboxViews(pagePath: string) {
  return [
    { id: "action", label: "Needs action", href: pagePath,
      includes: (document: Summary) => document.status === "needs_review" || document.status === "failed",
      empty: "No invoices need attention." },
    { id: "processing", label: "Processing", href: pagePath + "?view=processing",
      includes: isProcessing, empty: "No invoices are processing." },
    { id: "resolved", label: "Resolved", href: pagePath + "?view=resolved",
      includes: (document: Summary) => document.status === "approved" || document.status === "dismissed",
      empty: "No resolved invoices yet." },
    { id: "all", label: "All files", href: pagePath + "?view=all",
      includes: () => true, empty: "Upload an invoice to get started." },
  ] as const;
}

const queueIcons = {
  clipboard: ClipboardList,
  time: Clock3,
  warning: TriangleAlert,
} as const;

function InboxOverview({ documents, reviewer, pagePath }: {
  documents?: Summary[]; reviewer: boolean; pagePath: string;
}) {
  const queues = [
    { label: reviewer ? "Ready for review" : "Awaiting review", icon: "clipboard" as const,
      href: pagePath + "?status=needs_review",
      count: documents?.filter(document => document.status === "needs_review").length },
    { label: "Processing", icon: "time" as const, href: pagePath + "?view=processing",
      count: documents?.filter(isProcessing).length },
    { label: "Upload issues", icon: "warning" as const, href: pagePath + "?status=failed",
      count: documents?.filter(document => document.status === "failed").length },
  ];

  return (
    <section aria-label="Inbox overview" aria-busy={!documents} className="flex flex-col gap-2">
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
        {queues.map(queue => {
          const Icon = queueIcons[queue.icon];
          return queue.count === undefined ? (
            <div key={queue.href} className="inbox-metric rounded-xl border border-border bg-background" aria-hidden="true">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-8 w-10" />
            </div>
          ) : (
            <Link
              key={queue.href}
              href={queue.href}
              className="inbox-metric rounded-xl border border-border bg-background"
              data-queue={queue.icon}
              data-active={queue.count > 0}
            >
              <span className="inbox-metric-icon flex size-10 items-center justify-center rounded-md" aria-hidden="true">
                <Icon className="size-4" />
              </span>
              <span className="inbox-metric-copy flex flex-col gap-1">
                <span className="text-xs font-semibold text-muted-foreground">{queue.label}</span>
                <span className="text-xl font-semibold">{queue.count}</span>
              </span>
              <ArrowRight className="size-3.5 text-muted-foreground" aria-hidden="true" />
            </Link>
          );
        })}
      </div>
      {documents && documents.length >= 100 && (
        <p className="m-0 text-sm text-muted-foreground">Counts cover the 100 most recent files.</p>
      )}
    </section>
  );
}

function DocumentRow({ document, reviewer, pagePath }: {
  document: Summary; reviewer: boolean; pagePath: string;
}) {
  const isWord = document.filename.toLowerCase().endsWith(".docx");
  const invoiceLink = reviewer && document.status === "approved";
  const href = invoiceLink ? `${pagePath}/data/invoices/${document.id}` : `${pagePath}/documents/${document.id}`;
  const waiting = document.status === "needs_review";
  const failed = document.status === "failed";
  const action = failed ? "Resolve" : waiting && reviewer ? "Review" : invoiceLink ? "View invoice" : "View status";
  const status = failed ? document.can_retry ? "Retry available" : "Needs replacement" :
    waiting ? reviewer ? "Ready to review" : "Awaiting review" : undefined;

  return (
    <li className="inbox-row">
      <div className="inbox-document flex items-center gap-3">
        <span className="inbox-file-icon flex size-8 items-center justify-center rounded-md" aria-hidden="true">
          <FileText className="size-4" />
        </span>
        <div className="inbox-document-text flex flex-col gap-0.5">
          <strong className="text-xs font-semibold">{document.filename}</strong>
          <span className="text-sm text-muted-foreground">
            {isWord ? "Word DOCX" : "PDF"} ·{" "}
            <time dateTime={document.created_at}>{uploadedDate.format(new Date(document.created_at))}</time>
          </span>
        </div>
      </div>
      <div><DocumentStatus status={document.status} label={status} /></div>
      <Link
        href={href}
        className={cn(
          buttonVariants({ variant: waiting && reviewer ? "secondary" : "ghost", size: "sm" }),
          "inbox-row-action",
        )}
        aria-label={action + " " + document.filename}
      >
        {action}
        <ArrowRight className="size-3.5" aria-hidden="true" />
      </Link>
    </li>
  );
}

function RecentApproval({ pagePath }: { pagePath: string }) {
  const { data, error } = useWorkspaceResource<Invoice[]>("/invoices");
  const latest = data?.reduce<Invoice | undefined>((previous, invoice) =>
    !previous || Date.parse(invoice.approved_at) > Date.parse(previous.approved_at) ? invoice : previous, undefined);

  return (
    <section className="flex flex-col gap-3 rounded-xl border border-border bg-background p-4" aria-labelledby="inbox-approval-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 text-base font-semibold" id="inbox-approval-title">Recently approved</h2>
        <Link href={pagePath + "/data"}>Open Data</Link>
      </div>
      {latest ? (
        <div className="inbox-document-text flex flex-col gap-1 border-t border-border pt-3">
          <div className="flex flex-wrap justify-between gap-2">
            <Link href={`${pagePath}/data/invoices/${latest.document_id}`}>{latest.invoice_number}</Link>
            <span className="numeric text-xs font-semibold">{latest.invoice_total} {latest.currency}</span>
          </div>
          <Link href={`${pagePath}/data/vendors/${latest.vendor_id}`}>{latest.vendor}</Link>
        </div>
      ) : error ? (
        <p className="m-0 text-sm text-muted-foreground">Recent approvals are unavailable.</p>
      ) : data ? (
        <p className="m-0 text-sm text-muted-foreground">No approved invoices yet.</p>
      ) : (
        <Skeleton className="h-4 w-full" aria-label="Loading recent approvals" />
      )}
    </section>
  );
}

function Queue() {
  const params = useSearchParams();
  const { pagePath } = useWorkspaceScope();
  const { data: workspace } = useWorkspaceResource<Workspace>("");
  const { data: types } = useWorkspaceResource<DocumentType[]>("/types");
  const invoiceType = types?.find(type => type.kind === "invoice" && !type.archived);
  const reviewer = !!workspace?.permissions.can_review;
  const views = inboxViews(pagePath);
  const rawStatus = params.get("status");
  const status = rawStatus && Object.hasOwn(statusLabels, rawStatus) ? rawStatus as keyof typeof statusLabels : null;
  const reviewQueue = reviewer && status === "needs_review";
  const requestedView = views.find(view => view.id === params.get("view")) ?? views[0];
  const openView = reviewer ? views[0] : {
    ...views[0],
    label: "Open",
    empty: "No open files.",
    includes: (document: Summary) => views[0].includes(document) || isProcessing(document),
  };
  const filterViews = [openView, ...views.slice(1)];
  const view = requestedView.id === "action" ? openView : requestedView;
  const { data, error, reload } = useWorkspaceResource<Summary[]>(
    status ? `/documents?status=${status}` : "/documents",
    hasActiveDocuments,
  );
  const visible = data && (status ? data : data.filter(view.includes));
  const heading = reviewQueue ? "Review queue" : "Document inbox";
  const description = reviewQueue ? "Check extracted fields against the original before approving each invoice." :
    reviewer ? "Track new invoices, review extracted fields, and resolve upload issues." :
      "Upload invoices and follow them through processing and review.";
  const emptyMessage = status ? "No documents with this status." : view.empty;

  return (
    <div className="flex flex-col gap-6">
      <WorkspacePageHeader title={heading} description={description} featured={!status}>
        <Link href={pagePath + "/upload"} className={cn(buttonVariants())}>
          <Upload className="size-4" aria-hidden="true" />
          Upload invoice
        </Link>
      </WorkspacePageHeader>
      {!status && !error && <InboxOverview documents={data} reviewer={reviewer} pagePath={pagePath} />}
      <div className="inbox-work-area grid gap-4">
        <section className="min-w-0 rounded-xl border border-border bg-background" aria-labelledby="inbox-list-title">
          <div className="flex flex-wrap items-center justify-between gap-2 p-4">
            <h2 className="m-0 text-base font-semibold" id="inbox-list-title">
              {reviewQueue ? "Ready for review" : status ? statusLabels[status] : "Recent documents"}
            </h2>
            <div className="flex items-center gap-2">
              {visible && (
                <span className="text-sm text-muted-foreground">
                  {visible.length} {visible.length === 1 ? "file" : "files"}
                </span>
              )}
              <Button type="button" variant="link" size="sm" onClick={reload}>Refresh</Button>
            </div>
          </div>
          <div className="inbox-filter-bar flex flex-wrap items-center justify-between gap-2 border-b border-border px-4">
            <nav aria-label="Document status" className="inbox-filters flex flex-wrap gap-3">
              {filterViews.map(item => (
                <Link
                  key={item.id}
                  href={item.href}
                  aria-current={!status && item.id === view.id ? "page" : undefined}
                  scroll={false}
                >
                  {item.label}{!status && data && <span>{data.filter(item.includes).length}</span>}
                </Link>
              ))}
            </nav>
          </div>
          {error != null ? (
            <div className="p-4"><ErrorNotice title="Could not load documents" error={error} onRetry={reload} /></div>
          ) : !visible ? (
            <div className="p-4"><Loading>Loading documents…</Loading></div>
          ) : visible.length === 0 ? (
            <div className="p-4">
              <Empty>
                {data?.length === 0 && !status && view.id === "action" ? "Upload an invoice to get started." : emptyMessage}
              </Empty>
            </div>
          ) : (
            <>
              <div className="inbox-column-labels" aria-hidden="true"><span>Document</span><span>Status</span><span /></div>
              <ul className="inbox-rows">
                {visible.map(document => (
                  <DocumentRow key={document.id} document={document} reviewer={reviewer} pagePath={pagePath} />
                ))}
              </ul>
            </>
          )}
        </section>
        <aside className="flex min-w-0 flex-col gap-3" aria-label="Upload and recent activity">
          {invoiceType ? (
            <InvoiceUpload compact onUploaded={reload} typeVersion={invoiceType.version_id} />
          ) : types ? (
            <Empty>Ask a workspace manager to publish the Invoice type.</Empty>
          ) : (
            <Loading>Loading upload…</Loading>
          )}
          {reviewer && <RecentApproval pagePath={pagePath} />}
        </aside>
      </div>
    </div>
  );
}

export function AccountingInbox() {
  return <Suspense fallback={<Loading>Loading documents…</Loading>}><Queue /></Suspense>;
}
