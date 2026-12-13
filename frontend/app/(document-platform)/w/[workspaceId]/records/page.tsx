"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Search } from "lucide-react";
import { Button, buttonVariants } from "@/components/ui/button";
import { type DocumentType } from "@/lib/api/types";
import { useWorkspaceResource, useWorkspaceScope } from "@/features/workspace/scope";
import { Empty, ErrorNotice, Loading, WorkspaceInput, WorkspacePageHeader, WorkspaceSelect } from "@/components/workspace";
import { cn } from "@/lib/utils";

type Results = { has_more: boolean; items: { id: string; title: string; type_name: string; filename: string }[] };

export default function VerifiedRecords() {
  const { pagePath } = useWorkspaceScope();
  const { data: types } = useWorkspaceResource<DocumentType[]>("/types");
  const [filters, setFilters] = useState({ query: "", type: "", page: 1 });
  const params = new URLSearchParams({ q: filters.query, page: String(filters.page) });
  if (filters.type) params.set("type_id", filters.type);
  const { data, error, reload } = useWorkspaceResource<Results>(`/records?${params}`);

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setFilters({ query: String(fields.get("query") ?? "").trim(), type: String(fields.get("type") ?? ""), page: 1 });
  }

  return (
    <div className="flex flex-col gap-5">
      <WorkspacePageHeader title="Verified records">
        {types?.some(type => type.kind === "invoice") && (
          <Link href={pagePath + "/data"} className={cn(buttonVariants({ variant: "secondary" }))}>
            Invoices and vendors
          </Link>
        )}
      </WorkspacePageHeader>
      <form className="data-filters" aria-label="Search records" onSubmit={search}>
        <WorkspaceInput id="record-search" name="query" type="search" label="Search verified metadata" maxLength={150} />
        <WorkspaceSelect id="record-type" name="type" label="Document type">
          <option value="">All types</option>
          {types?.filter(type => type.kind === "custom").map(type => (
            <option key={type.id} value={type.id}>{type.name}</option>
          ))}
        </WorkspaceSelect>
        <Button type="submit">
          <Search className="size-4" aria-hidden="true" />
          Search
        </Button>
      </form>
      {error != null ? <ErrorNotice error={error} onRetry={reload} /> : !data ? <Loading>Loading verified records…</Loading> :
        data.items.length ? (
          <div className="rounded-xl border border-border bg-background p-4">
            {data.items.map((item, index) => (
              <div
                key={item.id}
                className={`flex flex-wrap items-start justify-between gap-3 py-3 ${index > 0 ? "border-t border-border" : ""}`}
              >
                <div className="inbox-document-text flex min-w-0 flex-col gap-1">
                  <Link href={`${pagePath}/documents/${item.id}`}>{item.title}</Link>
                  {item.title !== item.filename && <span className="text-sm">{item.filename}</span>}
                </div>
                <span className="text-sm text-muted-foreground">{item.type_name}</span>
              </div>
            ))}
          </div>
        ) : <Empty>No verified records match this search.</Empty>}
      {data && (filters.page > 1 || data.has_more) && (
        <div className="flex gap-2">
          <Button
            type="button"
            variant="secondary"
            disabled={filters.page === 1}
            onClick={() => setFilters(current => ({ ...current, page: current.page - 1 }))}
          >
            Previous page
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={!data.has_more}
            onClick={() => setFilters(current => ({ ...current, page: current.page + 1 }))}
          >
            Next page
          </Button>
        </div>
      )}
    </div>
  );
}
