"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useWorkspaceResource, useWorkspaceScope } from "@/features/workspace/scope";
import { type VendorDetail } from "@/lib/api/types";
import { Empty, ErrorNotice, Loading, WorkspacePageHeader } from "@/components/workspace";
import { InvoiceTable } from "@/features/invoices/invoice-table";

export function VendorDetailPage() {
  const { pagePath } = useWorkspaceScope();
  const { id } = useParams<{ id: string }>();
  const { data, error, reload } = useWorkspaceResource<VendorDetail>(`/vendors/${encodeURIComponent(id)}`);

  return (
    <div className="flex flex-col gap-5">
      <div><Link href={pagePath + "/data/vendors"}>Back to vendors</Link></div>
      {error != null ? <ErrorNotice error={error} onRetry={reload} /> : !data ? <Loading /> : (
        <>
          <WorkspacePageHeader title={data.name} />
          <div className="flex items-center gap-2">
            <h2 className="m-0 text-base font-semibold">Approved invoices</h2>
            <span className="numeric text-muted-foreground">({data.invoice_count})</span>
          </div>
          {data.invoices.length ? (
            <InvoiceTable invoices={data.invoices} showVendor={false} />
          ) : (
            <Empty>No invoices are linked to this vendor.</Empty>
          )}
        </>
      )}
    </div>
  );
}
