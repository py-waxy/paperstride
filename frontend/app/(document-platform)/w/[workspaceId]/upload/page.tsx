"use client";

import Link from "next/link";
import { useState } from "react";
import { InvoiceUpload } from "@/features/documents/upload";
import { type DocumentType, type Workspace } from "@/lib/api/types";
import { useWorkspaceResource, useWorkspaceScope } from "@/features/workspace/scope";
import { Empty, ErrorNotice, Loading, WorkspacePageHeader, WorkspaceSelect } from "@/components/workspace";

export default function WorkspaceUpload() {
  const { pagePath } = useWorkspaceScope();
  const workspace = useWorkspaceResource<Workspace>("");
  const types = useWorkspaceResource<DocumentType[]>("/types");
  const [version, setVersion] = useState("");
  if (workspace.error != null) return <ErrorNotice error={workspace.error} onRetry={workspace.reload} />;
  if (types.error != null) return <ErrorNotice error={types.error} onRetry={types.reload} />;
  if (!workspace.data || !types.data) return <Loading>Loading upload options…</Loading>;
  if (!workspace.data.permissions.can_submit) return <Empty>You do not have upload access in this workspace.</Empty>;
  const available = types.data.filter(type => !type.archived);
  const selected = available.find(type => type.version_id === version)?.version_id ?? available[0]?.version_id;
  return (
    <div className="flex flex-col gap-5">
      <WorkspacePageHeader title="Upload documents" description="Choose a document type for this batch. Paperstride will prefill its fields for review." />
      {selected ? (
        <>
          <WorkspaceSelect
            id="document-type"
            className="max-w-md"
            label="Document type"
            value={selected}
            onChange={event => setVersion(event.target.value)}
          >
            {available.map(type => (
              <option key={type.version_id} value={type.version_id}>{type.name} · v{type.version}</option>
            ))}
          </WorkspaceSelect>
          <InvoiceUpload key={selected} typeVersion={selected} />
        </>
      ) : (
        <Empty>
          Ask a workspace manager to publish a document type.
          {workspace.data.permissions.can_manage && <Link href={pagePath + "/settings"}>Manage document types</Link>}
        </Empty>
      )}
    </div>
  );
}
