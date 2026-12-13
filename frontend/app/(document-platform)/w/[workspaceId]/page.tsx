"use client";

import { Button, Column, Heading, Row, SmartLink, Text } from "@once-ui-system/core";
import { useState } from "react";
import { isProcessing, type Summary, type Workspace } from "../../../workspace-api";
import { useWorkspaceResource, useWorkspaceScope } from "../../../workspace-scope";
import { DocumentStatus, Empty, ErrorNotice, Loading, WorkspacePageHeader } from "../../../workspace-components";

const views = ["Needs action", "Processing", "All documents"] as const;
const hasActive = (results: Summary[]) => results.some(isProcessing);
function belongsTo(item: Summary, view: typeof views[number]) {
  if (view === "All documents") return true;
  if (view === "Processing") return isProcessing(item);
  return item.status === "needs_review" || item.status === "failed";
}

export default function WorkspaceInbox() {
  const { pagePath } = useWorkspaceScope();
  const { data: workspace, error } = useWorkspaceResource<Workspace>("");
  if (error != null) return <ErrorNotice error={error} />;
  if (!workspace) return <Loading>Loading workspace…</Loading>;
  const { can_review, can_submit, can_read_records, can_manage } = workspace.permissions;
  return <Column gap="20">
    <WorkspacePageHeader title="Document inbox" featured description="Track uploads and check extracted fields against their source.">
      {can_submit && <Button href={pagePath + "/upload"} prefixIcon="upload">Upload documents</Button>}
    </WorkspacePageHeader>
    {can_review || can_submit ? <DocumentQueue /> : <Empty>
      {can_read_records ? <SmartLink href={pagePath + "/records"}>Open verified records</SmartLink> :
        can_manage ? <SmartLink href={pagePath + "/settings"}>Manage document types</SmartLink> : "Ask an organization owner for document access."}
    </Empty>}
  </Column>;
}

function DocumentQueue() {
  const { pagePath } = useWorkspaceScope();
  const { data, error, reload } = useWorkspaceResource<Summary[]>("/documents", hasActive);
  const [view, setView] = useState<typeof views[number]>("Needs action");
  const items = data?.filter(item => belongsTo(item, view));
  return <Column as="section" aria-label="Workspace documents" border radius="l" background="page" padding="16" gap="12">
    <Heading as="h2" textVariant="heading-strong-s">Workspace documents</Heading>
    <Row className="platform-inbox-views" wrap gap="8" role="group" aria-label="Document filters">
      {views.map(option => <Button key={option} type="button" variant={view === option ? "secondary" : "tertiary"}
        aria-pressed={view === option} onClick={() => setView(option)}>
        {option}{data && <span className="numeric">{data.filter(item => belongsTo(item, option)).length}</span>}
      </Button>)}
      <Button type="button" variant="link" onClick={reload}>Refresh</Button>
    </Row>
    {error != null ? <ErrorNotice error={error} onRetry={reload} /> : !items ? <Loading>Loading documents…</Loading> :
      items.length === 0 ? <Empty>No documents in this view.</Empty> :
      items.map(item => <Row key={item.id} paddingY="12" borderTop wrap horizontal="between" gap="8" vertical="center">
        <Column minWidth="0" gap="4" className="inbox-document-text">
          <SmartLink href={`${pagePath}/documents/${item.id}`}>{item.filename}</SmartLink>
          <Text textVariant="body-default-s" onBackground="neutral-medium">{new Date(item.created_at).toLocaleDateString()}</Text>
        </Column>
        <DocumentStatus status={item.status} label={item.status === "approved" ? "Verified" : undefined} />
      </Row>)}
    {data?.length === 100 && <Text textVariant="body-default-s" onBackground="neutral-medium">Showing the 100 most recent documents.</Text>}
  </Column>;
}
