"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useWorkspaceResource, useWorkspaceScope } from "@/features/workspace/scope";
import { type DocumentDetail } from "@/lib/api/types";
import { Empty, ErrorNotice, invoiceFields, Loading, OriginalLink, WorkspacePageHeader } from "@/components/workspace";

export function InvoiceDetailPage() {
  const { apiPath, pagePath } = useWorkspaceScope();
  const { id } = useParams<{ id: string }>();
  const { data, error, reload } = useWorkspaceResource<DocumentDetail>(`/documents/${encodeURIComponent(id)}`);

  if (error != null) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Loading>Loading invoice…</Loading>;
  const { invoice } = data;
  if (!invoice) {
    return (
      <Empty>
        This invoice has not been approved. <Link href={`${pagePath}/documents/${data.id}`}>Open document</Link>
      </Empty>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div><Link href={pagePath + "/data"}>Back to approved invoices</Link></div>
      <WorkspacePageHeader title={invoice.invoice_number} />
      <section className="approved-record flex flex-col gap-4 rounded-xl border border-border bg-background p-5" aria-labelledby="approved-record-title">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <h2 className="m-0 text-base font-semibold" id="approved-record-title">Approved record</h2>
          {data.can_view_source && <OriginalLink href={`/api${apiPath}/documents/${data.id}/source`} format={data.format} />}
        </div>
        <dl>
          <div className="record-total">
            <dt>Grand total</dt>
            <dd className="numeric">{invoice.invoice_total} {invoice.currency}</dd>
          </div>
          {invoiceFields.filter(({ name }) => !["invoice_number", "invoice_total", "currency"].includes(name)).map(({ name, label }) => (
            <div key={name}>
              <dt>{label}</dt>
              <dd>
                {name === "vendor" ? (
                  <Link href={`${pagePath}/data/vendors/${invoice.vendor_id}`}>{invoice.vendor}</Link>
                ) : invoice[name] ?? "Not shown"}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
