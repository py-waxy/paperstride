"use client";

import { useWorkspaceResource, useWorkspaceScope } from "../../workspace-scope";

import { Button, Column } from "@once-ui-system/core";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, type FormEvent } from "react";
import { type Invoice } from "../../workspace-api";
import { Empty, ErrorNotice, Loading, WorkspaceInput, WorkspacePageHeader } from "../../workspace-components";
import { InvoiceTable } from "./invoice-table";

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

  return <Column gap="20">
    <WorkspacePageHeader title="Approved invoices" />
    <form key={filterString} className="data-filters" aria-label="Invoice filters" onSubmit={search}>
      {filters.map(({ name, label, type }) => <WorkspaceInput key={name} id={name} name={name} label={label}
        type={type} defaultValue={params.get(name) ?? ""} />)}
      <Button type="submit" prefixIcon="search">Search</Button>
      {filterString && <Button href={pagePath + "/data"} variant="secondary">Clear filters</Button>}
    </form>
    {error != null ? <ErrorNotice error={error} onRetry={reload} /> : !data ? <Loading /> : data.length === 0 ?
      <Empty>{filterString ? "No approved invoices match these filters." : "No invoices have been approved yet."}</Empty> :
      <InvoiceTable invoices={data} />}
  </Column>;
}

export default function Invoices() {
  return <Suspense fallback={<Loading />}><InvoiceSearch /></Suspense>;
}
