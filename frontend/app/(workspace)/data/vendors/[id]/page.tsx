"use client";

import { useWorkspaceResource, useWorkspaceScope } from "../../../../workspace-scope";

import Link from "next/link";
import { Column, Heading, Row, Text } from "@once-ui-system/core";
import { useParams } from "next/navigation";
import { type VendorDetail } from "../../../../workspace-api";
import { Empty, ErrorNotice, Loading, WorkspacePageHeader } from "../../../../workspace-components";
import { InvoiceTable } from "../../invoice-table";

export default function VendorPage() {
  const { pagePath } = useWorkspaceScope();
  const { id } = useParams<{ id: string }>();
  const { data, error, reload } = useWorkspaceResource<VendorDetail>(`/vendors/${encodeURIComponent(id)}`);

  return <Column gap="20">
    <div><Link href={pagePath + "/data/vendors"}>Back to vendors</Link></div>
    {error != null ? <ErrorNotice error={error} onRetry={reload} /> : !data ? <Loading /> : <>
      <WorkspacePageHeader title={data.name} />
      <Row gap="8" vertical="center"><Heading as="h2" textVariant="heading-strong-s">Approved invoices</Heading>
        <Text className="numeric" onBackground="neutral-medium">({data.invoice_count})</Text></Row>
      {data.invoices.length ? <InvoiceTable invoices={data.invoices} showVendor={false} /> : <Empty>No invoices are linked to this vendor.</Empty>}
    </>}
  </Column>;
}
