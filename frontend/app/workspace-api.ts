"use client";

import { useEffect, useState } from "react";

export type Role = "submitter" | "reviewer" | "records";
export type Identity = {
  account_id: string;
  email: string;
  role: Role;
  is_administrator: boolean;
  workspace_id: string;
  workspace_name: string;
  has_default_membership?: boolean;
};
export type Status = "queued" | "processing" | "needs_review" | "failed" | "approved" | "dismissed";
export type FieldName = "vendor" | "invoice_number" | "invoice_date" | "due_date" | "currency" | "invoice_total";
export type Suggestion = {
  value: string | null;
  raw: string | null;
  page: number | null;
  box: [number, number, number, number] | null;
  location: string | null;
  state: "suggested" | "missing" | "ambiguous" | "absent";
};

export type Summary = {
  id: string;
  filename: string;
  created_at: string;
  status: Status;
  error: string | null;
  can_retry: boolean;
};

export const isProcessing = ({ status }: Summary) => status === "queued" || status === "processing";

export type Invoice = {
  [Field in FieldName]: Field extends "due_date" ? string | null : string;
} & { document_id: string; vendor_id: string; approved_at: string };

export type Vendor = {
  id: string;
  name: string;
  invoice_count: number;
  latest_invoice_date: string | null;
};

export type VendorDetail = Vendor & { invoices: Invoice[] };

export type DuplicateCandidate = {
  document_id: string;
  filename: string;
  reason: "identical_file" | "vendor_and_number";
  approved: boolean;
};

export type DocumentDetail = Summary & {
  format: "pdf" | "docx";
  suggestions: Record<FieldName, Suggestion> | null;
  invoice: Invoice | null;
  can_review: boolean;
  can_view_source: boolean;
  duplicates: DuplicateCandidate[];
  document_type?: DocumentType | null;
  revision: number;
  extraction_notice?: string | null;
  record?: Record<string, string | null> | null;
};

export type Permissions = { can_submit: boolean; can_review: boolean; can_read_records: boolean; can_manage: boolean };
export type Workspace = {
  id: string; name: string; organization_id: string; organization_name: string;
  permissions: Permissions; can_manage_members: boolean; account_id: string;
};
export type DocumentField = {
  key: string;
  label: string;
  kind: "text" | "date" | "decimal" | "boolean" | "choice";
  required: boolean;
  hint: string;
  choices: string[];
};
export type DocumentType = {
  id: string; version_id: string; version: number; name: string; kind: "invoice" | "custom"; archived: boolean; fields: DocumentField[];
};

export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly duplicates?: DuplicateCandidate[]) {
    super(message);
  }
}

export async function api<T>(path: string, options?: RequestInit): Promise<T> {
  const response = await fetch(`/api${path}`, { cache: "no-store", ...options });
  if (!response.ok) {
    const problem = await response.json().catch(() => null);
    const detail = problem?.detail;
    const message = typeof detail === "string" ? detail : detail?.message;
    throw new ApiError(response.status, typeof message === "string" ? message :
      response.status === 422 ? "Check the submitted fields and try again." : "The request could not finish. Try again.",
      Array.isArray(detail?.duplicates) ? detail.duplicates : undefined);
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
