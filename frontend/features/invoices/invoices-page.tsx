"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, type FormEvent } from "react";
import { Search } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { useWorkspaceResource, useWorkspaceScope } from "@/features/workspace/scope";
import { type Invoice } from "@/lib/api/types";
import { Empty, ErrorNotice, Loading, WorkspaceInput, WorkspacePageHeader } from "@/components/workspace";
import { InvoiceTable } from "@/features/invoices/invoice-table";
import { cn } from "@/lib/utils";

const filters = [
  { name: "vendor", label: "Vendor", type: "search" },
  { name: "invoice_number", label: "Invoice number", type: "search" },
  { name: "date_from", label: "From date", type: "date" },
  { name: "date_to", label: "To date", type: "date" },
] as const;

function InvoiceSearch() {
  const { pagePath } = useWorkspaceScope();
  const router = useRouter();
  const params = useSearchParams();
  const filterString = params.toString();
  const { data, error, reload } = useWorkspaceResource<Invoice[]>(`/invoices${filterString ? `?${filterString}` : ""}`);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new URLSearchParams();
    const fields = new FormData(event.currentTarget);
    for (const { name } of filters) {
      const value = String(fields.get(name) ?? "").trim();
      if (value) query.set(name, value);
    }
    router.push(query.size ? `${pagePath}/data?${query}` : pagePath + "/data");
  }

  return (
    <div className="flex flex-col gap-5">
      <WorkspacePageHeader title="Approved invoices" />
      <form key={filterString} className="data-filters" aria-label="Invoice filters" onSubmit={search}>
        {filters.map(({ name, label, type }) => (
          <WorkspaceInput key={name} id={name} name={name} label={label} type={type} defaultValue={params.get(name) ?? ""} />
        ))}
        <Button type="submit">
          <Search className="size-4" aria-hidden="true" />
          Search
        </Button>
        {filterString && (
          <Link href={pagePath + "/data"} className={cn(buttonVariants({ variant: "secondary" }))}>Clear filters</Link>
        )}
      </form>
      {error != null ? <ErrorNotice error={error} onRetry={reload} /> : !data ? <Loading /> : data.length === 0 ?
        <Empty>{filterString ? "No approved invoices match these filters." : "No invoices have been approved yet."}</Empty> :
        <InvoiceTable invoices={data} />}
    </div>
  );
}

export function InvoicesPage() {
  return <Suspense fallback={<Loading />}><InvoiceSearch /></Suspense>;
}
