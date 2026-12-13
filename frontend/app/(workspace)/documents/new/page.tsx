import Link from "next/link";
import { Column } from "@once-ui-system/core";
import { WorkspacePageHeader } from "../../../workspace-components";
import { InvoiceUpload } from "../invoice-upload";

export default function UploadPage() {
  return <Column gap="20" horizontal="start">
    <Link href="/documents">Back to inbox</Link>
    <WorkspacePageHeader title="Upload invoice" description="Add PDFs or Word documents to extract invoice fields for review." />
    <InvoiceUpload />
  </Column>;
}
