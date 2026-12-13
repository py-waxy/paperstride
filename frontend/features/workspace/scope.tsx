"use client";

import { createContext, useContext } from "react";
import { useResource } from "@/lib/api/browser";

export const WorkspaceScope = createContext({ apiPath: "", pagePath: "" });

export function useWorkspaceScope() {
  return useContext(WorkspaceScope);
}

export function useWorkspaceResource<T>(path: string, keepPolling?: (data: T) => boolean) {
  const { apiPath } = useWorkspaceScope();
  return useResource<T>(apiPath + path, keepPolling);
}
