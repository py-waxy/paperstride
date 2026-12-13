"use client";

import { useParams, usePathname } from "next/navigation";
import { type ReactNode } from "react";
import { Database, Inbox, Settings, Table2 } from "lucide-react";
import { WorkspaceShell, WorkspaceNavLink } from "@/features/workspace/shell";
import { useResource } from "@/lib/api/browser";
import { ApiError, type DocumentType, type Workspace } from "@/lib/api/types";
import { Empty, ErrorNotice, Loading } from "@/components/workspace";
import { WorkspaceScope } from "@/features/workspace/scope";
import { isAccountingWorkspace } from "@/features/workspace/accounting";

export default function DocumentPlatform({ children }: { children: ReactNode }) {
  const { workspaceId } = useParams<{ workspaceId?: string }>();
  const path = usePathname();
  const pagePath = workspaceId ? `/w/${encodeURIComponent(workspaceId)}` : "";
  const apiPath = workspaceId ? `/workspaces/${encodeURIComponent(workspaceId)}` : "";
  const { data, error, reload } = useResource<Workspace>(apiPath || null);
  const types = useResource<DocumentType[]>(apiPath ? `${apiPath}/types` : null);
  const access = data?.permissions;
  const accounting = !!data && isAccountingWorkspace(data, types.data);
  const activeWorkspacePath = path.slice(pagePath.length);
  const inside = (segment: string) => activeWorkspacePath === segment || activeWorkspacePath.startsWith(segment + "/");
  const destinations = [
    { name: "Inbox", path: "", icon: <Inbox className="size-4" aria-hidden="true" />,
      visible: !!data && (!!access?.can_submit || !!access?.can_review),
      selected: activeWorkspacePath === "" || inside("/documents") || inside("/upload") },
    { name: "Records", path: "/records", icon: <Table2 className="size-4" aria-hidden="true" />,
      visible: access?.can_read_records, selected: inside("/records") },
    { name: "Data", path: "/data", icon: <Database className="size-4" aria-hidden="true" />,
      visible: access?.can_read_records && accounting, selected: inside("/data") },
    { name: "Settings", path: "/settings", icon: <Settings className="size-4" aria-hidden="true" />,
      visible: access?.can_manage || data?.can_manage_members, selected: inside("/settings") },
  ] as const;

  return (
    <WorkspaceShell
      workspace={data?.name}
      organization={data?.organization_name}
      navigation={
        <nav role="navigation" aria-label="Workspace" className="workspace-nav flex flex-col gap-1">
          {destinations.filter(item => item.visible).map(item => (
            <WorkspaceNavLink
              key={item.name}
              href={pagePath + item.path}
              label={item.name}
              icon={item.icon}
              selected={item.selected}
            />
          ))}
        </nav>
      }
    >
      {!workspaceId ? children :
        error instanceof ApiError && error.status === 404 ? <Empty>This workspace is unavailable.</Empty> :
          error != null ? <ErrorNotice error={error} onRetry={reload} /> :
            !data ? <Loading>Opening workspace…</Loading> :
              <WorkspaceScope key={workspaceId} value={{ pagePath, apiPath }}>{children}</WorkspaceScope>}
    </WorkspaceShell>
  );
}
