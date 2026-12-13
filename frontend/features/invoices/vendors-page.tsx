"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, type FormEvent } from "react";
import { Search } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { useWorkspaceResource, useWorkspaceScope } from "@/features/workspace/scope";
import { type Vendor } from "@/lib/api/types";
import { Empty, ErrorNotice, Loading, WorkspaceInput, WorkspacePageHeader } from "@/components/workspace";
import { cn } from "@/lib/utils";

function VendorDirectory() {
  const { pagePath } = useWorkspaceScope();
  const router = useRouter();
  const query = useSearchParams().get("q") ?? "";
  const { data, error, reload } = useWorkspaceResource<Vendor[]>(`/vendors${query ? `?q=${encodeURIComponent(query)}` : ""}`);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const name = String(new FormData(event.currentTarget).get("q") ?? "").trim();
    router.push(name ? `${pagePath}/data/vendors?q=${encodeURIComponent(name)}` : pagePath + "/data/vendors");
  }

  return (
    <div className="flex flex-col gap-5">
      <WorkspacePageHeader title="Vendors" />
      <form className="data-filters" key={query} aria-label="Vendor search" onSubmit={search}>
        <WorkspaceInput id="vendor-search" type="search" label="Vendor name" name="q" defaultValue={query} />
        <Button type="submit">
          <Search className="size-4" aria-hidden="true" />
          Search
        </Button>
        {query && (
          <Link href={pagePath + "/data/vendors"} className={cn(buttonVariants({ variant: "secondary" }))}>Clear search</Link>
        )}
      </form>
      {error != null ? <ErrorNotice error={error} onRetry={reload} /> : !data ? <Loading /> : data.length === 0 ?
        <Empty>{query ? "No vendors match this search." : "Vendors appear here when their first invoice is approved."}</Empty> :
        (
          <div className="table-scroll" role="region" aria-label="Vendor results" tabIndex={0}>
            <table>
              <thead>
                <tr>
                  <th scope="col">Vendor</th>
                  <th scope="col" className="table-number">Approved invoices</th>
                  <th scope="col">Latest invoice date</th>
                </tr>
              </thead>
              <tbody>
                {data.map(vendor => (
                  <tr key={vendor.id}>
                    <th scope="row" className="vendor-cell">
                      <Link href={`${pagePath}/data/vendors/${vendor.id}`}>{vendor.name}</Link>
                    </th>
                    <td className="table-number">{vendor.invoice_count}</td>
                    <td className="table-date">
                      {vendor.latest_invoice_date ? (
                        <time dateTime={vendor.latest_invoice_date}>{vendor.latest_invoice_date}</time>
                      ) : "Not shown"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </div>
  );
}

export function VendorsPage() {
  return <Suspense fallback={<Loading />}><VendorDirectory /></Suspense>;
}
