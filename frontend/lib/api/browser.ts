"use client";

import { useEffect, useState } from "react";
import { ApiError, type DuplicateCandidate } from "./types";

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, { cache: "no-store", ...options });
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    const detail = problem?.detail;
    const message = typeof detail === "string" ? detail : detail?.message;
    throw new ApiError(response.status, typeof message === "string" ? message :
      response.status === 422 ? "Check the submitted fields and try again." : "The request could not finish. Try again.",
      Array.isArray(detail?.duplicates) ? detail.duplicates as DuplicateCandidate[] : undefined);
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

export function jsonBody(body: object): RequestInit {
  return { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}

export function errorMessage(error: unknown): string {
  return error instanceof ApiError ? error.message : "Could not connect to the workspace. Try again.";
}

export function useResource<T>(path: string | null, keepPolling?: (data: T) => boolean) {
  const [revision, setRevision] = useState(0);
  const key = `${path}:${revision}`;
  const [result, setResult] = useState<{ key: string; data?: T; error?: unknown }>();

  useEffect(() => {
    if (path === null) return;
    const resourcePath = path;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const data = await api<T>(resourcePath, { signal: controller.signal });
        if (controller.signal.aborted) return;
        setResult({ key, data });
        if (keepPolling?.(data)) timer = setTimeout(load, 2000);
      } catch (error) {
        if (!controller.signal.aborted) setResult({ key, error });
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [key, path, keepPolling]);

  return { ...(result?.key === key ? result : undefined), reload: () => setRevision(current => current + 1) };
}
