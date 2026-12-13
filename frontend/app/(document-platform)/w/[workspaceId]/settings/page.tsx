"use client";

import { Button, Column, Heading, Row, Text } from "@once-ui-system/core";
import { useState, type FormEvent } from "react";
import { PermissionChoices, usePermissions } from "../../../../platform/permissions";
import { TypeEditor } from "../../../../platform/type-editor";
import { api, jsonBody, type DocumentType, type Permissions, type Workspace } from "../../../../workspace-api";
import { useWorkspaceResource, useWorkspaceScope } from "../../../../workspace-scope";
import { Empty, ErrorNotice, Loading, WorkspaceInput, WorkspacePageHeader } from "../../../../workspace-components";

export default function WorkspaceSettings() {
  const { data: workspace, error, reload } = useWorkspaceResource<Workspace>("");
  if (error != null) return <ErrorNotice error={error} onRetry={reload} />;
  if (!workspace) return <Loading>Loading settings…</Loading>;
  if (!workspace.permissions.can_manage) return <Empty>You do not have access to these settings.</Empty>;
  return <Column gap="20">
    <WorkspacePageHeader title="Workspace settings" />
    <Types />
    {workspace.can_manage_members && <Members accountId={workspace.account_id} />}
  </Column>;
}

function Types() {
  const { apiPath } = useWorkspaceScope();
  const { data, error, reload } = useWorkspaceResource<DocumentType[]>("/types");
  const [editing, setEditing] = useState<DocumentType | "new">();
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

  return <Column gap="12">
    <Row horizontal="between" vertical="center" gap="8" wrap>
      <Heading as="h2" textVariant="heading-strong-m">Document types</Heading>
      {!editing && <Button type="button" onClick={() => setEditing("new")}>New document type</Button>}
    </Row>
    {failure != null && <ErrorNotice error={failure} />}
    {data.length > 0 && <Column border radius="l" background="page" padding="16">
      {data.map((type, index) => <Row key={type.id} wrap gap="8" paddingY="12" borderTop={index > 0} horizontal="between">
        <Text>{type.name} · v{type.version}{type.archived ? " · Archived" : ""}</Text>
        {!type.archived && type.kind === "custom" && <Row gap="8">
          <Button type="button" size="s" variant="secondary" aria-label={`Edit ${type.name}`} onClick={() => setEditing(type)}>Edit</Button>
          <Button type="button" size="s" variant="tertiary" aria-label={`Archive ${type.name}`} onClick={() => void archive(type)}>Archive</Button>
        </Row>}
      </Row>)}
    </Column>}
    {editing && <TypeEditor key={editing === "new" ? "new" : editing.id}
      documentType={editing === "new" ? undefined : editing} onClose={() => { setEditing(undefined); reload(); }} />}
  </Column>;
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

  return <Column gap="12">
    <Heading as="h2" textVariant="heading-strong-m">Workspace members</Heading>
    {error != null ? <ErrorNotice error={error} onRetry={reload} /> : !members ? <Loading>Loading members…</Loading> :
      <Column border radius="l" background="page" padding="16">
        {members.map((member, index) => <Row key={member.account_id} borderTop={index > 0} paddingY="12" horizontal="between" gap="8" wrap>
          <Column gap="4" minWidth="0" className="inbox-document-text">
            <Text>{member.email}</Text>
            <Text textVariant="body-default-s" onBackground="neutral-medium">{[
              member.permissions.can_submit && "Upload", member.permissions.can_review && "Verify",
              member.permissions.can_read_records && "Records", member.permissions.can_manage && "Manage types",
            ].filter(Boolean).join(" · ")}</Text>
          </Column>
          {member.account_id !== accountId && <Button type="button" size="s" variant="secondary"
            onClick={() => void revoke(member)}>Revoke access</Button>}
        </Row>)}
      </Column>}
    <form className="platform-form" onSubmit={invite}>
      <Heading as="h3" textVariant="heading-strong-s">Create an invitation</Heading>
      <Text onBackground="neutral-medium">Share the invitation with the teammate after their local login has been provisioned.</Text>
      <WorkspaceInput id="invite-email" name="email" type="email" label="Teammate email" required />
      <PermissionChoices value={permissions} onChange={setPermissions} includeManager />
      {failure != null && <ErrorNotice error={failure} />}
      <Button type="submit" loading={pending}>Create invitation</Button>
      {token && <Column gap="8" role="status">
        <WorkspaceInput id="local-invite-link" label="Invitation link"
          value={`${window.location.origin}/workspaces#invite=${token}`} readOnly onFocus={event => event.currentTarget.select()} />
        <Text textVariant="body-default-s">This link can be used once and expires in 48 hours.</Text>
      </Column>}
    </form>
  </Column>;
}
