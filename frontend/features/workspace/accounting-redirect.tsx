"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect } from "react";
import { useResource } from "@/lib/api/browser";
import { ApiError, type Workspace } from "@/lib/api/types";
import { ErrorNotice, Loading } from "@/components/workspace";
import { isAccountingWorkspace } from "@/features/workspace/accounting";

type Directory = { workspaces: Workspace[] };

function Redirect({ path }: { path: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const { data, error, reload } = useResource<Directory>("/workspaces");

  useEffect(() => {
    if (error instanceof ApiError && error.status === 401) {
      router.replace("/login");
      return;
    }
    if (!data) return;
    const accounting = data.workspaces.filter(workspace => isAccountingWorkspace(workspace));
    if (accounting.length !== 1) {
      router.replace("/workspaces");
      return;
    }
    const query = search.toString();
    const target = `/w/${encodeURIComponent(accounting[0].id)}${path}`;
    router.replace(query ? `${target}?${query}` : target);
  }, [data, error, path, router, search]);

  if (error instanceof ApiError && error.status === 401) {
    return <Loading>Opening sign-in…</Loading>;
  }
  if (error != null) {
    return (
      <div className="signed-in-workspace flex min-h-dvh items-start justify-center bg-background text-foreground" data-theme="dark">
        <main className="centered pt-16"><ErrorNotice error={error} onRetry={reload} /></main>
      </div>
    );
  }
  return (
    <div className="signed-in-workspace flex min-h-dvh items-start justify-center bg-background text-foreground" data-theme="dark">
      <main className="centered pt-16"><Loading>Opening Accounting…</Loading></main>
    </div>
  );
}

/** Resolve the member's only Accounting workspace and replace to `/w/{id}{path}`. */
export function AccountingRedirect({ path }: { path: string }) {
  return <Suspense fallback={<Loading>Opening Accounting…</Loading>}><Redirect path={path} /></Suspense>;
}
