"use client";

import { Nav, NavItem } from "@once-ui-system/core";
import { useParams, usePathname } from "next/navigation";
import { type ReactNode } from "react";
import { WorkspaceShell } from "../platform/workspace-shell";
import { ApiError, useResource, type Workspace } from "../workspace-api";
import { Empty, ErrorNotice, Loading } from "../workspace-components";
import { WorkspaceScope } from "../workspace-scope";

export default function DocumentPlatform({ children }: { children: ReactNode }) {
  const { workspaceId } = useParams<{ workspaceId?: string }>();
  const path = usePathname();
  const pagePath = workspaceId ? `/w/${encodeURIComponent(workspaceId)}` : "";
  const apiPath = workspaceId ? `/workspaces/${encodeURIComponent(workspaceId)}` : "";
  const { data, error, reload } = useResource<Workspace>(apiPath || null);
  const access = data?.permissions;
  const activeWorkspacePath = path.slice(pagePath.length);
  const inside = (segment: string) => activeWorkspacePath === segment || activeWorkspacePath.startsWith(segment + "/");
  const destinations = [
    { name: "Inbox", path: "", icon: "inbox", visible: !!data, selected: activeWorkspacePath === "" || inside("/documents") },
    { name: "Upload", path: "/upload", icon: "upload", visible: access?.can_submit, selected: inside("/upload") },
    { name: "Records", path: "/records", icon: "table", visible: access?.can_read_records, selected: inside("/records") || inside("/data") },
    { name: "Settings", path: "/settings", icon: "settings", visible: access?.can_manage, selected: inside("/settings") },
  ] as const;

  return <WorkspaceShell workspace={data?.name} organization={data?.organization_name} navigation={
    <Nav role="navigation" aria-label="Workspace" tone="brand" variant="subtle" className="workspace-nav">
      <NavItem href="/workspaces" label="Workspaces" icon="grid" selected={!workspaceId} />
      {destinations.filter(item => item.visible).map(item =>
        <NavItem key={item.name} href={pagePath + item.path} label={item.name} icon={item.icon} selected={item.selected} />)}
    </Nav>
  }>
    {!workspaceId ? children :
      error instanceof ApiError && error.status === 404 ? <Empty>This workspace is unavailable.</Empty> :
        error != null ? <ErrorNotice error={error} onRetry={reload} /> :
          !data ? <Loading>Opening workspace…</Loading> :
            <WorkspaceScope key={workspaceId} value={{ pagePath, apiPath }}>{children}</WorkspaceScope>}
  </WorkspaceShell>;
}
