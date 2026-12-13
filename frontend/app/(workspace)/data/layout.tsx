"use client";

import Link from "next/link";
import { Column, Row } from "@once-ui-system/core";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useWorkspaceScope } from "../../workspace-scope";

export default function DataLayout({ children }: { children: ReactNode }) {
  const { pagePath } = useWorkspaceScope();
  const vendors = usePathname().startsWith(pagePath + "/data/vendors");
  return <Column gap="20">
    <Row as="nav" className="data-navigation" aria-label="Data" borderBottom gap="16">
      <Link href={pagePath + "/data"} aria-current={vendors ? undefined : "true"}>Invoices</Link>
      <Link href={pagePath + "/data/vendors"} aria-current={vendors ? "true" : undefined}>Vendors</Link>
    </Row>
    {children}
  </Column>;
}
