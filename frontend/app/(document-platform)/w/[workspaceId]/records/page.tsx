"use client";

import { Button, Column, Row, SmartLink, Text } from "@once-ui-system/core";
import { useState, type FormEvent } from "react";
import { type DocumentType } from "../../../../workspace-api";
import { useWorkspaceResource, useWorkspaceScope } from "../../../../workspace-scope";
import { Empty, ErrorNotice, Loading, WorkspaceInput, WorkspacePageHeader } from "../../../../workspace-components";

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

  return <Column gap="20">
    <WorkspacePageHeader title="Verified records">
      {types?.some(type => type.kind === "invoice") && <Button href={pagePath + "/data"} variant="secondary">Invoices and vendors</Button>}
    </WorkspacePageHeader>
    <form className="data-filters" aria-label="Search records" onSubmit={search}>
      <WorkspaceInput id="record-search" name="query" type="search" label="Search verified metadata" maxLength={150} />
      <label className="platform-select">Document type
        <select name="type"><option value="">All types</option>{types?.filter(type => type.kind === "custom").map(type =>
          <option key={type.id} value={type.id}>{type.name}</option>)}</select>
      </label>
      <Button type="submit" prefixIcon="search">Search</Button>
    </form>
    {error != null ? <ErrorNotice error={error} onRetry={reload} /> : !data ? <Loading>Loading verified records…</Loading> :
      data.items.length ? <Column border radius="l" padding="16" background="page">
        {data.items.map((item, index) => <Row key={item.id} wrap gap="12" horizontal="between" paddingY="12" borderTop={index > 0}>
          <Column minWidth="0" className="inbox-document-text" gap="4">
            <SmartLink href={`${pagePath}/documents/${item.id}`}>{item.title}</SmartLink>
            {item.title !== item.filename && <Text textVariant="body-default-s">{item.filename}</Text>}
          </Column>
          <Text textVariant="body-default-s" onBackground="neutral-medium">{item.type_name}</Text>
        </Row>)}
      </Column> : <Empty>No verified records match this search.</Empty>}
    {data && (filters.page > 1 || data.has_more) && <Row gap="8">
      <Button type="button" variant="secondary" disabled={filters.page === 1}
        onClick={() => setFilters(current => ({ ...current, page: current.page - 1 }))}>Previous page</Button>
      <Button type="button" variant="secondary" disabled={!data.has_more}
        onClick={() => setFilters(current => ({ ...current, page: current.page + 1 }))}>Next page</Button>
    </Row>}
  </Column>;
}
