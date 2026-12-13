"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useWorkspaceScope } from "@/features/workspace/scope";

export function DataLayout({ children }: { children: ReactNode }) {
  const { pagePath } = useWorkspaceScope();
  const vendors = usePathname().startsWith(pagePath + "/data/vendors");
  return (
    <div className="flex flex-col gap-5">
      <nav className="data-navigation flex gap-4 border-b border-border" aria-label="Data">
        <Link href={pagePath + "/data"} aria-current={vendors ? undefined : "true"}>Invoices</Link>
        <Link href={pagePath + "/data/vendors"} aria-current={vendors ? "true" : undefined}>Vendors</Link>
      </nav>
      {children}
    </div>
  );
}
