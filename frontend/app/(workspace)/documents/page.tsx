"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useContext } from "react";
import { Button, Card, Column, Grid, Heading, Icon, Row, Skeleton, SmartLink, Text } from "@once-ui-system/core";
import { isProcessing, type Invoice, type Summary, useResource } from "../../workspace-api";
import { DocumentStatus, Empty, ErrorNotice, Loading, statusLabels, WorkspacePageHeader } from "../../workspace-components";
import { WorkspaceRole } from "../../workspace-role";
import { InvoiceUpload } from "./invoice-upload";

const uploadedDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const hasActiveDocuments = (documents: Summary[]) => documents.some(isProcessing);

const inboxViews = [
  { id: "action", label: "Needs action", href: "/documents",
    includes: (document: Summary) => document.status === "needs_review" || document.status === "failed",
    empty: "No invoices need attention." },
  { id: "processing", label: "Processing", href: "/documents?view=processing",
    includes: isProcessing, empty: "No invoices are processing." },
  { id: "resolved", label: "Resolved", href: "/documents?view=resolved",
    includes: (document: Summary) => document.status === "approved" || document.status === "dismissed",
    empty: "No resolved invoices yet." },
  { id: "all", label: "All files", href: "/documents?view=all",
    includes: () => true, empty: "Upload an invoice to get started." },
] as const;

function InboxOverview({ documents, reviewer }: { documents?: Summary[]; reviewer: boolean }) {
  const queues = [
    { label: reviewer ? "Ready for review" : "Awaiting review", icon: "clipboard", href: "/documents?status=needs_review",
      count: documents?.filter(document => document.status === "needs_review").length },
    { label: "Processing", icon: "time", href: "/documents?view=processing",
      count: documents?.filter(isProcessing).length },
    { label: "Upload issues", icon: "warning", href: "/documents?status=failed",
      count: documents?.filter(document => document.status === "failed").length },
  ] as const;

  return <Column as="section" aria-label="Inbox overview" aria-busy={!documents} gap="8">
    <Grid columns={3} gap="12" xs={{ gap: "8" }}>
      {queues.map(queue => queue.count === undefined ?
        <Column key={queue.href} className="inbox-metric" background="page" border radius="l" aria-hidden="true">
          <Skeleton width={96} size="s" /><Skeleton width="40" size="l" />
        </Column> :
        <Card key={queue.href} href={queue.href} fillWidth className="inbox-metric" data-queue={queue.icon} data-active={queue.count > 0}
          background="page" radius="l" border tint="brand">
          <Row className="inbox-metric-icon" width="40" height="40" center radius="m" aria-hidden="true">
            <Icon name={queue.icon} size="s" />
          </Row>
          <Column className="inbox-metric-copy" gap="4">
            <Text textVariant="label-strong-s" onBackground="neutral-medium">{queue.label}</Text>
            <Text textVariant="heading-strong-l">{queue.count}</Text>
          </Column>
          <Icon name="arrowRight" size="xs" onBackground="neutral-medium" aria-hidden="true" />
        </Card>)}
    </Grid>
    {documents && documents.length >= 100 && <Text textVariant="body-default-s" onBackground="neutral-medium">
      Counts cover the 100 most recent files.
    </Text>}
  </Column>;
}

function DocumentRow({ document, reviewer }: { document: Summary; reviewer: boolean }) {
  const isWord = document.filename.toLowerCase().endsWith(".docx");
  const invoiceLink = reviewer && document.status === "approved";
  const href = invoiceLink ? "/data/invoices/" + document.id : "/documents/" + document.id;
  const waiting = document.status === "needs_review";
  const failed = document.status === "failed";
  const action = failed ? "Resolve" : waiting && reviewer ? "Review" : invoiceLink ? "View invoice" : "View status";
  const status = failed ? document.can_retry ? "Retry available" : "Needs replacement" :
    waiting ? reviewer ? "Ready to review" : "Awaiting review" : undefined;

  return <li className="inbox-row">
    <Row className="inbox-document" gap="12" vertical="center">
      <Row className="inbox-file-icon" width="32" height="32" center radius="m" aria-hidden="true">
        <Icon name="document" size="s" />
      </Row>
      <Column className="inbox-document-text" gap="2">
        <Text as="strong" textVariant="label-strong-s">{document.filename}</Text>
        <Text textVariant="body-default-s" onBackground="neutral-medium">{isWord ? "Word DOCX" : "PDF"} · <time dateTime={document.created_at}>
          {uploadedDate.format(new Date(document.created_at))}
        </time></Text>
      </Column>
    </Row>
    <div><DocumentStatus status={document.status} label={status} /></div>
    <Button variant={waiting && reviewer ? "secondary" : "tertiary"} size="s" className="inbox-row-action" href={href}
      aria-label={action + " " + document.filename} suffixIcon="arrowRight">{action}</Button>
  </li>;
}

function RecentApproval() {
  const { data, error } = useResource<Invoice[]>("/invoices");
  const latest = data?.reduce<Invoice | undefined>((previous, invoice) =>
    !previous || Date.parse(invoice.approved_at) > Date.parse(previous.approved_at) ? invoice : previous, undefined);

  return <Column as="section" background="page" border radius="l" padding="16" gap="12"
    aria-labelledby="inbox-approval-title">
    <Row horizontal="between" vertical="center" gap="8" wrap>
      <Heading as="h2" textVariant="heading-strong-s" id="inbox-approval-title">Recently approved</Heading>
      <SmartLink href="/data">Open Data</SmartLink>
    </Row>
    {latest ? <Column borderTop paddingTop="12" gap="4" className="inbox-document-text">
      <Row horizontal="between" gap="8" wrap>
        <SmartLink href={"/data/invoices/" + latest.document_id}>{latest.invoice_number}</SmartLink>
        <Text textVariant="label-strong-s" className="numeric">{latest.invoice_total} {latest.currency}</Text>
      </Row>
      <SmartLink href={"/data/vendors/" + latest.vendor_id}>{latest.vendor}</SmartLink>
    </Column> : error ? <Text textVariant="body-default-s" onBackground="neutral-medium">Recent approvals are unavailable.</Text> :
      data ? <Text textVariant="body-default-s" onBackground="neutral-medium">No approved invoices yet.</Text> :
        <Skeleton width="100%" size="s" aria-label="Loading recent approvals" />}
  </Column>;
}

function Queue() {
  const params = useSearchParams();
  const reviewer = useContext(WorkspaceRole) === "reviewer";
  const rawStatus = params.get("status");
  const status = rawStatus && Object.hasOwn(statusLabels, rawStatus) ? rawStatus as keyof typeof statusLabels : null;
  const reviewQueue = reviewer && status === "needs_review";
  const requestedView = inboxViews.find(view => view.id === params.get("view")) ?? inboxViews[0];
  const openView = reviewer ? inboxViews[0] : { ...inboxViews[0], label: "Open", empty: "No open files.",
    includes: (document: Summary) => inboxViews[0].includes(document) || isProcessing(document) };
  const views = [openView, ...inboxViews.slice(1)];
  const view = requestedView.id === "action" ? openView : requestedView;
  const { data, error, reload } = useResource<Summary[]>(status ? "/documents?status=" + status : "/documents", hasActiveDocuments);
  const visible = data && (status ? data : data.filter(view.includes));
  const heading = reviewQueue ? "Review queue" : "Document inbox";
  const description = reviewQueue ? "Check extracted fields against the original before approving each invoice." :
    reviewer ? "Track new invoices, review extracted fields, and resolve upload issues." :
      "Upload invoices and follow them through processing and review.";
  const emptyMessage = status ? "No documents with this status." : view.empty;

  return <Column gap="24">
    <WorkspacePageHeader title={heading} description={description} featured={!status}>
      <Button href="/documents/new" prefixIcon="upload">Upload invoice</Button>
    </WorkspacePageHeader>
    {!status && !error && <InboxOverview documents={data} reviewer={reviewer} />}
    <Grid gap="16" className="inbox-work-area">
      <Column as="section" minWidth="0" background="page" border radius="l" aria-labelledby="inbox-list-title">
        <Row horizontal="between" vertical="center" gap="8" padding="16" wrap>
          <Heading as="h2" textVariant="heading-strong-s" id="inbox-list-title">
            {reviewQueue ? "Ready for review" : status ? statusLabels[status] : "Recent documents"}
          </Heading>
          <Row vertical="center" gap="8">
            {visible && <Text textVariant="body-default-s" onBackground="neutral-medium">
              {visible.length} {visible.length === 1 ? "file" : "files"}
            </Text>}
            <Button type="button" variant="link" size="s" onClick={reload}>Refresh</Button>
          </Row>
        </Row>
        <Row className="inbox-filter-bar" horizontal="between" vertical="center" gap="8" paddingX="16" borderBottom wrap>
          <Row as="nav" aria-label="Document status" className="inbox-filters" gap="12" wrap>
            {views.map(item => <Link key={item.id} href={item.href}
              aria-current={!status && item.id === view.id ? "page" : undefined} scroll={false}>
              {item.label}{!status && data && <span>{data.filter(item.includes).length}</span>}
            </Link>)}
          </Row>
        </Row>
        {error != null ? <Column padding="16"><ErrorNotice title="Could not load documents" error={error} onRetry={reload} /></Column> :
          !visible ? <Column padding="16"><Loading>Loading documents…</Loading></Column> :
          visible.length === 0 ? <Column padding="16"><Empty>
            {data?.length === 0 && !status && view.id === "action" ? "Upload an invoice to get started." : emptyMessage}
          </Empty></Column> :
            <>
              <div className="inbox-column-labels" aria-hidden="true"><span>Document</span><span>Status</span><span /></div>
              <ul className="inbox-rows">
                {visible.map(document => <DocumentRow key={document.id} document={document} reviewer={reviewer} />)}
              </ul>
            </>}
      </Column>
      <Column as="aside" minWidth="0" gap="12" aria-label="Upload and recent activity">
        <InvoiceUpload compact onUploaded={reload} />
        {reviewer && <RecentApproval />}
      </Column>
    </Grid>
  </Column>;
}

export default function Documents() {
  return <Suspense fallback={<Loading>Loading documents…</Loading>}><Queue /></Suspense>;
}
