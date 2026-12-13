"use client";

import { useWorkspaceResource, useWorkspaceScope } from "../../../../workspace-scope";

import Link from "next/link";
import { Column, Heading, Row } from "@once-ui-system/core";
import { useParams } from "next/navigation";
import { type DocumentDetail } from "../../../../workspace-api";
import { Empty, ErrorNotice, invoiceFields, Loading, OriginalLink, WorkspacePageHeader } from "../../../../workspace-components";

export default function InvoicePage() {
  const { apiPath, pagePath } = useWorkspaceScope();
  const { id } = useParams<{ id: string }>();
  const { data, error, reload } = useWorkspaceResource<DocumentDetail>(`/documents/${encodeURIComponent(id)}`);

  if (error != null) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Loading>Loading invoice…</Loading>;
  const { invoice } = data;
  if (!invoice) return <Empty>
    This invoice has not been approved. <Link href={`${pagePath}/documents/${data.id}`}>Open document</Link>
  </Empty>;

  return <Column gap="20">
    <div><Link href={pagePath + "/data"}>Back to approved invoices</Link></div>
    <WorkspacePageHeader title={invoice.invoice_number} />
    <Column as="section" className="approved-record" background="page" border radius="l" padding="20" gap="16"
      aria-labelledby="approved-record-title">
      <Row horizontal="between" vertical="center" borderBottom paddingBottom="16" wrap gap="12">
        <Heading as="h2" textVariant="heading-strong-s" id="approved-record-title">Approved record</Heading>
        {data.can_view_source && <OriginalLink href={`/api${apiPath}/documents/${data.id}/source`} format={data.format} />}
      </Row>
      <dl>
        <div className="record-total">
          <dt>Grand total</dt>
          <dd className="numeric">{invoice.invoice_total} {invoice.currency}</dd>
        </div>
        {invoiceFields.filter(({ name }) => !["invoice_number", "invoice_total", "currency"].includes(name)).map(({ name, label }) =>
          <div key={name}>
            <dt>{label}</dt>
            <dd>{name === "vendor" ? <Link href={`${pagePath}/data/vendors/${invoice.vendor_id}`}>{invoice.vendor}</Link> : invoice[name] ?? "Not shown"}</dd>
          </div>)}
      </dl>
    </Column>
  </Column>;
}
