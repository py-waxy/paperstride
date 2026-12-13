"use client";

import { useWorkspaceScope } from "@/features/workspace/scope";
import Link from "next/link";
import type { Invoice } from "@/lib/api/types";

export function InvoiceTable({ invoices, showVendor = true }: { invoices: Invoice[]; showVendor?: boolean }) {
  const { pagePath } = useWorkspaceScope();
  return <div className="table-scroll" role="region" aria-label="Invoice results" tabIndex={0}><table>
    <thead><tr>
      <th scope="col">Invoice number</th>{showVendor && <th scope="col">Vendor</th>}
      <th scope="col">Invoice date</th><th scope="col">Due date</th><th scope="col" className="table-number">Total</th>
    </tr></thead>
    <tbody>{invoices.map(invoice => <tr key={invoice.document_id}>
      <th scope="row" className="invoice-identifier"><Link href={`${pagePath}/data/invoices/${invoice.document_id}`}>{invoice.invoice_number}</Link></th>
      {showVendor && <td className="vendor-cell"><Link href={`${pagePath}/data/vendors/${invoice.vendor_id}`}>{invoice.vendor}</Link></td>}
      <td className="table-date"><time dateTime={invoice.invoice_date}>{invoice.invoice_date}</time></td>
      <td className="table-date">{invoice.due_date ? <time dateTime={invoice.due_date}>{invoice.due_date}</time> : "Not shown"}</td>
      <td className="table-number">{invoice.invoice_total} {invoice.currency}</td>
    </tr>)}</tbody>
  </table></div>;
}

