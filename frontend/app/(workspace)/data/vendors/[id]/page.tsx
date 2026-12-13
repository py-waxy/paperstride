"use client";

import { useParams } from "next/navigation";
import { AccountingRedirect } from "@/features/workspace/accounting-redirect";

export default function VendorRedirect() {
  const { id } = useParams<{ id: string }>();
  return <AccountingRedirect path={`/data/vendors/${encodeURIComponent(id)}`} />;
}
