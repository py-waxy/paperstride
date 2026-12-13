"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, type ReactNode } from "react";
import { Nav, NavItem, StyleScope } from "@once-ui-system/core";
import { darkWorkspaceTheme } from "../../once-ui.config";
import { WorkspaceShell } from "../platform/workspace-shell";
import { ApiError, type Identity, type Role, useResource } from "../workspace-api";
import { ErrorNotice, Loading } from "../workspace-components";
import { WorkspaceRole } from "../workspace-role";

function WorkspaceNavigation({ role, path }: { role: Role; path: string }) {
  const searchParams = useSearchParams();
  const reviewing = role === "reviewer" && (path === "/documents" && searchParams.get("status") === "needs_review" ||
    path.startsWith("/documents/") && path !== "/documents/new");
  const inInbox = path.startsWith("/documents") && !reviewing;
  const inData = path.startsWith("/data");
  return <Nav role="navigation" aria-label="Workspace" className="workspace-nav" tone="brand" variant="subtle">
    <NavItem label="Workspaces" icon="grid" href="/workspaces" />
    {role !== "records" && <NavItem label="Inbox" icon="inbox" href="/documents"
      selected={inInbox} aria-current={inInbox ? "page" : undefined} />}
    {role === "reviewer" && <NavItem label="Review" icon="clipboard" href="/documents?status=needs_review"
      selected={reviewing} aria-current={reviewing ? "page" : undefined} />}
    {role !== "submitter" && <NavItem label="Data" icon="table" href="/data"
      selected={inData} aria-current={inData ? "page" : undefined} />}
  </Nav>;
}

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const { data, error, reload } = useResource<Identity>("/session");
  const role = data?.role;
  const signedOut = error instanceof ApiError && error.status === 401;
  const recordsOnQueue = role === "records" && (path === "/documents" || path === "/documents/new");
  const inData = path === "/data" || path.startsWith("/data/");
  const submitterOnRecords = role === "submitter" && inData;

  useEffect(() => {
    if (signedOut) router.replace("/login");
    else if (error instanceof ApiError && error.status === 404) router.replace("/workspaces");
    else if (recordsOnQueue) router.replace("/data");
    else if (submitterOnRecords) router.replace("/documents");
  }, [error, signedOut, recordsOnQueue, submitterOnRecords, router]);

  if (!data || !role || recordsOnQueue || submitterOnRecords) {
    return <StyleScope config={darkWorkspaceTheme} className="signed-in-workspace" background="page">
      <main className="centered">
        {error && !signedOut ? <ErrorNotice error={error} onRetry={reload} /> :
          <Loading>Opening workspace…</Loading>}
      </main>
    </StyleScope>;
  }

  const roleLabel = role === "records" ? "Records user" : role === "reviewer" ? "Reviewer" : "Submitter";
  return <WorkspaceShell workspace="Accounting" organization={data.workspace_name}
    accountLabel={data.is_administrator ? roleLabel + " · Administrator" : roleLabel}
    navigation={<Suspense><WorkspaceNavigation role={role} path={path} /></Suspense>}>
    <WorkspaceRole value={role}>{children}</WorkspaceRole>
  </WorkspaceShell>;
}
