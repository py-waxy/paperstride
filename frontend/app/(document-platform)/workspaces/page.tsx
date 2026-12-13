"use client";

import { Button, Card, Column, Dialog, Heading, Icon, Row, Text } from "@once-ui-system/core";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { defaultPermissions, PermissionChoices, usePermissions } from "../../platform/permissions";
import { api, ApiError, jsonBody, useResource, type Workspace } from "../../workspace-api";
import { Empty, ErrorNotice, Loading, WorkspaceInput, WorkspacePageHeader } from "../../workspace-components";

type Directory = { workspaces: Workspace[]; organizations: { id: string; name: string }[] };
type Action = "create" | "join";

function subscribeToHash(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

function WorkspaceCard({ workspace }: { workspace: Workspace }) {
  const { permissions } = workspace;
  const access = [
    permissions.can_submit && "Upload",
    permissions.can_review && "Review",
    permissions.can_read_records && "Records",
    permissions.can_manage && "Settings",
  ].filter(Boolean);
  return <Card href={`/w/${workspace.id}`} aria-label={workspace.name}
    aria-describedby={access.length ? `permissions-${workspace.id}` : undefined} fillWidth border radius="l"
    background="page" tint="brand" className="workspace-directory-card">
    <Row gap="12" vertical="center" fillWidth>
      <Row width="40" height="40" center radius="m" className="workspace-context-icon" aria-hidden="true">
        <Icon name="folder" size="s" />
      </Row>
      <Column gap="4" minWidth="0" flex={1}>
        <Text textVariant="heading-strong-s">{workspace.name}</Text>
        {access.length > 0 && <Text id={`permissions-${workspace.id}`} textVariant="body-default-s" onBackground="neutral-medium">
          {access.join(" · ")}
        </Text>}
      </Column>
      <Icon name="arrowRight" size="s" onBackground="brand-medium" aria-hidden="true" />
    </Row>
  </Card>;
}

function WorkspaceActionDialog({ action, organizations, invitation, onClose }: {
  action?: Action; organizations: Directory["organizations"]; invitation: string; onClose: () => void;
}) {
  const router = useRouter();
  const { permissions, setPermissions } = usePermissions();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>();
  const creating = action === "create";

  function close() {
    if (pending) return;
    setError(undefined);
    setPermissions(defaultPermissions);
    onClose();
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const path = creating ? "/workspaces" : "/workspaces/accept-invitation";
    const payload = creating ? { organization_id: fields.get("organization"), name: fields.get("name"),
      starter: fields.get("starter"), permissions } : { token: String(fields.get("token") ?? "").trim() };
    setPending(true);
    setError(undefined);
    try {
      const workspace = await api<Workspace>(path, jsonBody(payload));
      setPermissions(defaultPermissions);
      onClose();
      router.push(`/w/${workspace.id}`);
    } catch (failure) {
      setError(failure);
    } finally {
      setPending(false);
    }
  }

  return <Dialog open={!!action} onClose={close} closeOnClickaway={false} theme="dark"
    className="workspace-dialog workspace-action-dialog"
    title={creating ? "Create a workspace" : "Join a workspace"}
    description={creating ? "Choose a starting template and the document access you need." :
      "Use the invitation code shared by your workspace owner."}>
    {action && <form key={action} className="workspace-action-form" onSubmit={submit} aria-busy={pending}>
      {creating ? <>
        <label className="platform-select">Organization<select name="organization">{organizations.map(org =>
          <option key={org.id} value={org.id}>{org.name}</option>)}</select></label>
        <WorkspaceInput id="workspace-name" name="name" label="Workspace name" required maxLength={100} />
        <label className="platform-select">Starting template<select name="starter">
          <option value="blank">Blank</option><option value="accounting">Accounting</option>
          <option value="guidelines">General Guidelines</option><option value="brand">Brand Documents</option>
        </select></label>
        <Column gap="8">
          <Text textVariant="label-strong-s">Your document permissions</Text>
          <PermissionChoices value={permissions} onChange={setPermissions} />
        </Column>
      </> : <WorkspaceInput id="invitation-token" name="token" label="Invitation code"
        defaultValue={invitation} maxLength={80} required />}
      {error != null && <ErrorNotice error={error} />}
      <Row gap="8" wrap>
        <Button type="submit" loading={pending}>{creating ? "Create workspace" : "Join workspace"}</Button>
        <Button type="button" variant="secondary" disabled={pending} onClick={close}>Cancel</Button>
      </Row>
    </form>}
  </Dialog>;
}

export default function WorkspacePicker() {
  const { data, error, reload } = useResource<Directory>("/workspaces");
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [action, setAction] = useState<Action>();
  const [dismissedInvitation, setDismissedInvitation] = useState("");
  const hash = useSyncExternalStore(subscribeToHash, () => window.location.hash, () => "");
  const incoming = new URLSearchParams(hash.slice(1)).get("invite") ?? "";
  const invitation = /^[A-Za-z0-9_-]{43}$/.test(incoming) ? incoming : "";
  const signedOut = error instanceof ApiError && error.status === 401;
  useEffect(() => {
    if (signedOut) router.replace(`/login${window.location.hash}`);
  }, [router, signedOut]);

  if (signedOut) return <Loading>Opening sign-in…</Loading>;
  if (error != null) return <ErrorNotice error={error} onRetry={reload} />;
  if (!data) return <Loading>Loading workspaces…</Loading>;

  const query = search.trim().toLocaleLowerCase();
  const groups = new Map<string, Workspace[]>();
  for (const workspace of data.workspaces) {
    if (!workspace.name.toLocaleLowerCase().includes(query) && !workspace.organization_name.toLocaleLowerCase().includes(query)) continue;
    const group = groups.get(workspace.organization_id);
    if (group) group.push(workspace);
    else groups.set(workspace.organization_id, [workspace]);
  }
  const activeAction = action ?? (invitation && invitation !== dismissedInvitation ? "join" : undefined);

  function closeAction() {
    setAction(undefined);
    if (invitation) {
      setDismissedInvitation(invitation);
      window.history.replaceState(null, "", window.location.pathname + window.location.search);
    }
  }

  return <Column gap="24">
    <WorkspacePageHeader title="Workspaces" featured description="Find a workspace to upload documents, review extracted fields, or open verified records.">
      <Row gap="8" wrap>
        {data.organizations.length > 0 && <Button type="button" prefixIcon="plus" onClick={() => setAction("create")}>Create workspace</Button>}
        <Button type="button" variant="secondary" onClick={() => setAction("join")}>Join workspace</Button>
      </Row>
    </WorkspacePageHeader>
    {data.workspaces.length > 0 && <div className="workspace-directory-search">
      <WorkspaceInput id="search-workspaces" label="Search workspaces" type="search" value={search}
        onChange={event => setSearch(event.target.value)} />
    </div>}
    {groups.size > 0 ? Array.from(groups, ([organizationId, workspaces]) =>
      <Column as="section" key={organizationId} gap="12" aria-labelledby={`organization-${organizationId}`}>
        <Heading id={`organization-${organizationId}`} as="h2" textVariant="heading-strong-m">{workspaces[0].organization_name}</Heading>
        <div className="workspace-directory-grid">
          {workspaces.map(workspace => <WorkspaceCard key={workspace.id} workspace={workspace} />)}
        </div>
      </Column>) : <Empty>
        {data.workspaces.length === 0 ? "You haven’t joined a workspace yet." : "No workspaces match your search."}
        <Row marginTop="8">
          {data.workspaces.length === 0 ?
            <Button type="button" variant="secondary" onClick={() => setAction("join")}>Join workspace</Button> :
            <Button type="button" variant="secondary" onClick={() => setSearch("")}>Clear search</Button>}
        </Row>
      </Empty>}
    <WorkspaceActionDialog action={activeAction} organizations={data.organizations} invitation={invitation} onClose={closeAction} />
  </Column>;
}
