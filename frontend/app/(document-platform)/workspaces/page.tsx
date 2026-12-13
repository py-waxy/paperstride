"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type FormEvent } from "react";
import { ArrowRight, Folder, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { defaultPermissions, PermissionChoices, usePermissions } from "@/features/workspace/permissions";
import { api, jsonBody, useResource } from "@/lib/api/browser";
import { ApiError, type Workspace } from "@/lib/api/types";
import { Empty, ErrorNotice, Loading, WorkspaceInput, WorkspacePageHeader, WorkspaceSelect } from "@/components/workspace";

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
  return (
    <Link
      href={`/w/${workspace.id}`}
      aria-label={workspace.name}
      aria-describedby={access.length ? `permissions-${workspace.id}` : undefined}
      className="workspace-directory-card flex w-full items-center gap-3 rounded-xl border border-border bg-background ring-1 ring-foreground/10"
    >
      <div className="workspace-context-icon flex size-10 shrink-0 items-center justify-center rounded-md" aria-hidden="true">
        <Folder className="size-4" />
      </div>
      <div className="min-w-0 flex-1 space-y-1">
        <div className="text-base font-semibold">{workspace.name}</div>
        {access.length > 0 && (
          <div id={`permissions-${workspace.id}`} className="text-sm text-muted-foreground">
            {access.join(" · ")}
          </div>
        )}
      </div>
      <ArrowRight className="size-4 shrink-0 text-primary" aria-hidden="true" />
    </Link>
  );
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
    const payload = creating ? {
      organization_id: fields.get("organization"),
      name: fields.get("name"),
      starter: fields.get("starter"),
      permissions,
    } : { token: String(fields.get("token") ?? "").trim() };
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

  return (
    <Dialog open={!!action} onOpenChange={open => { if (!open) close(); }}>
      <DialogContent
        className="workspace-dialog workspace-action-dialog sm:max-w-md"
        showCloseButton={!pending}
      >
        <DialogHeader>
          <DialogTitle>{creating ? "Create a workspace" : "Join a workspace"}</DialogTitle>
          <DialogDescription>
            {creating
              ? "Choose a starting template and the document access you need."
              : "Use the invitation code shared by your workspace owner."}
          </DialogDescription>
        </DialogHeader>
        {action && (
          <form key={action} className="workspace-action-form" onSubmit={submit} aria-busy={pending}>
            {creating ? (
              <>
                <WorkspaceSelect id="workspace-organization" name="organization" label="Organization">
                  {organizations.map(org => (
                    <option key={org.id} value={org.id}>{org.name}</option>
                  ))}
                </WorkspaceSelect>
                <WorkspaceInput id="workspace-name" name="name" label="Workspace name" required maxLength={100} />
                <WorkspaceSelect id="workspace-starter" name="starter" label="Starting template">
                  <option value="blank">Blank</option>
                  <option value="accounting">Accounting</option>
                  <option value="guidelines">General Guidelines</option>
                  <option value="brand">Brand Documents</option>
                </WorkspaceSelect>
                <div className="flex flex-col gap-2">
                  <span className="text-xs font-semibold">Your document permissions</span>
                  <PermissionChoices value={permissions} onChange={setPermissions} />
                </div>
              </>
            ) : (
              <WorkspaceInput
                id="invitation-token"
                name="token"
                label="Invitation code"
                defaultValue={invitation}
                maxLength={80}
                required
              />
            )}
            {error != null && <ErrorNotice error={error} />}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" disabled={pending}>
                {pending ? (creating ? "Creating…" : "Joining…") : creating ? "Create workspace" : "Join workspace"}
              </Button>
              <Button type="button" variant="secondary" disabled={pending} onClick={close}>Cancel</Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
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

  return (
    <div className="flex flex-col gap-6">
      <WorkspacePageHeader
        title="Workspaces"
        featured
        description="Find a workspace to upload documents, review extracted fields, or open verified records."
      >
        <div className="flex flex-wrap gap-2">
          {data.organizations.length > 0 && (
            <Button type="button" onClick={() => setAction("create")}>
              <Plus className="size-4" aria-hidden="true" />
              Create workspace
            </Button>
          )}
          <Button type="button" variant="secondary" onClick={() => setAction("join")}>Join workspace</Button>
        </div>
      </WorkspacePageHeader>
      {data.workspaces.length > 0 && (
        <div className="workspace-directory-search">
          <WorkspaceInput
            id="search-workspaces"
            label="Search workspaces"
            type="search"
            value={search}
            onChange={event => setSearch(event.target.value)}
          />
        </div>
      )}
      {groups.size > 0 ? Array.from(groups, ([organizationId, workspaces]) => (
        <section key={organizationId} className="flex flex-col gap-3" aria-labelledby={`organization-${organizationId}`}>
          <h2 id={`organization-${organizationId}`} className="m-0 text-lg font-semibold">
            {workspaces[0].organization_name}
          </h2>
          <div className="workspace-directory-grid">
            {workspaces.map(workspace => <WorkspaceCard key={workspace.id} workspace={workspace} />)}
          </div>
        </section>
      )) : (
        <Empty>
          {data.workspaces.length === 0 ? "You haven’t joined a workspace yet." : "No workspaces match your search."}
          <div className="mt-2">
            {data.workspaces.length === 0 ? (
              <Button type="button" variant="secondary" onClick={() => setAction("join")}>Join workspace</Button>
            ) : (
              <Button type="button" variant="secondary" onClick={() => setSearch("")}>Clear search</Button>
            )}
          </div>
        </Empty>
      )}
      <WorkspaceActionDialog
        action={activeAction}
        organizations={data.organizations}
        invitation={invitation}
        onClose={closeAction}
      />
    </div>
  );
}
