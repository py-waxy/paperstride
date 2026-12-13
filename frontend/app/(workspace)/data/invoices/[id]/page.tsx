"use client";

import { useParams } from "next/navigation";
import { AccountingRedirect } from "@/features/workspace/accounting-redirect";

export default function InvoiceRedirect() {
  const { id } = useParams<{ id: string }>();
  return <AccountingRedirect path={`/data/invoices/${encodeURIComponent(id)}`} />;
}
