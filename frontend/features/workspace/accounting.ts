import type { DocumentType, Workspace } from "@/lib/api/types";

/** Accounting workspaces own the invoice type, or are named Accounting in local seed. */
export function isAccountingWorkspace(
  workspace: Pick<Workspace, "name">,
  types?: DocumentType[] | null,
) {
  if (workspace.name === "Accounting") return true;
  return !!types?.some(type => type.kind === "invoice");
}
