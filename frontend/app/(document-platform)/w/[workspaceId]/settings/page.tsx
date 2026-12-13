"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { PermissionChoices, usePermissions } from "@/features/workspace/permissions";
import { TypeEditor } from "@/features/document-types/type-editor";
import { api, jsonBody } from "@/lib/api/browser";
import type { DocumentType, Permissions, Workspace } from "@/lib/api/types";
import { useWorkspaceResource, useWorkspaceScope } from "@/features/workspace/scope";
import { Empty, ErrorNotice, Loading, WorkspaceInput, WorkspacePageHeader } from "@/components/workspace";

export default function WorkspaceSettings() {
  const { data: workspace, error, reload } = useWorkspaceResource<Workspace>("");
  const [editing, setEditing] = useState<DocumentType | "new">();
  if (error != null) return <ErrorNotice error={error} onRetry={reload} />;
  if (!workspace) return <Loading>Loading settings…</Loading>;
  if (!workspace.permissions.can_manage) return <Empty>You do not have access to these settings.</Empty>;
  const creating = editing === "new";
  return (
    <div className="flex flex-col gap-5">
      <WorkspacePageHeader
        title={editing ? (creating ? "Create a document type" : `Edit ${editing.name}`) : "Workspace settings"}
        description={editing
          ? (creating ? "Name the type and the fields a reviewer will check." : "Publishing creates a new version for future uploads.")
          : "Document types control what gets extracted. Members control who can use this workspace."}
      />
      {editing ? (
        <TypeEditor
          key={creating ? "new" : editing.id}
          documentType={creating ? undefined : editing}
          onClose={() => setEditing(undefined)}
        />
      ) : (
        <>
          <Types onEdit={setEditing} />
          {workspace.can_manage_members && <Members accountId={workspace.account_id} />}
        </>
      )}
    </div>
  );
}

function Types({ onEdit }: { onEdit: (type: DocumentType | "new") => void }) {
  const { apiPath } = useWorkspaceScope();
  const { data, error, reload } = useWorkspaceResource<DocumentType[]>("/types");
  const [failure, setFailure] = useState<unknown>();

  async function archive(type: DocumentType) {
    if (!window.confirm(`Archive ${type.name} for future uploads?`)) return;
    try {
      setFailure(undefined);
      await api(`${apiPath}/types/${type.id}/archive`, { method: "POST" });
      reload();
    } catch (problem) {
      setFailure(problem);
    }
  }

  if (error != null) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Loading>Loading document types…</Loading>;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="m-0 text-lg font-semibold">Document types</h2>
        <Button type="button" onClick={() => onEdit("new")}>New document type</Button>
      </div>
      {failure != null && <ErrorNotice error={failure} />}
      {data.length > 0 && (
        <div className="rounded-xl border border-border bg-background p-4">
          {data.map((type, index) => (
            <div
              key={type.id}
              className={`flex flex-wrap items-center justify-between gap-2 py-3 ${index > 0 ? "border-t border-border" : ""}`}
            >
              <span>{type.name} · v{type.version}{type.archived ? " · Archived" : ""}</span>
              {!type.archived && type.kind === "custom" && (
                <div className="flex gap-2">
                  <Button type="button" size="sm" variant="secondary" aria-label={`Edit ${type.name}`} onClick={() => onEdit(type)}>
                    Edit
                  </Button>
                  <Button type="button" size="sm" variant="ghost" aria-label={`Archive ${type.name}`} onClick={() => void archive(type)}>
                    Archive
                  </Button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

type Member = { account_id: string; email: string; permissions: Permissions };
function Members({ accountId }: { accountId: string }) {
  const { apiPath } = useWorkspaceScope();
  const { data: members, error, reload } = useWorkspaceResource<Member[]>("/members");
  const { permissions, setPermissions } = usePermissions({ can_submit: true, can_review: false, can_read_records: false, can_manage: false });
  const [token, setToken] = useState("");
  const [pending, setPending] = useState(false);
  const [failure, setFailure] = useState<unknown>();

  async function invite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setFailure(undefined);
    setToken("");
    try {
      const result = await api<{ token: string }>(apiPath + "/invitations", jsonBody({ email: form.get("email"), permissions }));
      setToken(result.token);
    } catch (problem) {
      setFailure(problem);
    } finally {
      setPending(false);
    }
  }

  async function revoke(member: Member) {
    if (!window.confirm(`Revoke workspace access for ${member.email}?`)) return;
    setFailure(undefined);
    try {
      await api(`${apiPath}/members/${member.account_id}`, { method: "DELETE" });
      reload();
    } catch (problem) {
      setFailure(problem);
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <h2 className="m-0 text-lg font-semibold">Workspace members</h2>
      {error != null ? <ErrorNotice error={error} onRetry={reload} /> : !members ? <Loading>Loading members…</Loading> : (
        <div className="rounded-xl border border-border bg-background p-4">
          {members.map((member, index) => (
            <div
              key={member.account_id}
              className={`flex flex-wrap items-center justify-between gap-2 py-3 ${index > 0 ? "border-t border-border" : ""}`}
            >
              <div className="inbox-document-text flex min-w-0 flex-col gap-1">
                <span>{member.email}</span>
                <span className="text-sm text-muted-foreground">
                  {[
                    member.permissions.can_submit && "Upload",
                    member.permissions.can_review && "Verify",
                    member.permissions.can_read_records && "Records",
                    member.permissions.can_manage && "Manage types",
                  ].filter(Boolean).join(" · ")}
                </span>
              </div>
              {member.account_id !== accountId && (
                <Button type="button" size="sm" variant="secondary" onClick={() => void revoke(member)}>
                  Revoke access
                </Button>
              )}
            </div>
          ))}
        </div>
      )}
      <form className="platform-form" onSubmit={invite}>
        <h3 className="m-0 text-base font-semibold">Create an invitation</h3>
        <p className="m-0 text-muted-foreground">Share the invitation with the teammate after their local login has been provisioned.</p>
        <WorkspaceInput id="invite-email" name="email" type="email" label="Teammate email" required />
        <PermissionChoices value={permissions} onChange={setPermissions} includeManager />
        {failure != null && <ErrorNotice error={failure} />}
        <Button type="submit" disabled={pending}>{pending ? "Creating…" : "Create invitation"}</Button>
        {token && (
          <div className="flex flex-col gap-2" role="status">
            <WorkspaceInput
              id="local-invite-link"
              label="Invitation link"
              value={`${window.location.origin}/workspaces#invite=${token}`}
              readOnly
              onFocus={event => event.currentTarget.select()}
            />
            <p className="m-0 text-sm">This link can be used once and expires in 48 hours.</p>
          </div>
        )}
      </form>
    </div>
  );
}
