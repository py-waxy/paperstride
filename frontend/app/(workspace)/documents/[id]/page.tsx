"use client";

import { useParams } from "next/navigation";
import { AccountingRedirect } from "@/features/workspace/accounting-redirect";

export default function DocumentRedirect() {
  const { id } = useParams<{ id: string }>();
  return <AccountingRedirect path={`/documents/${encodeURIComponent(id)}`} />;
}
