import type { Status } from "@/lib/api/types";

export const statusLabels: Record<Status, string> = {
  queued: "Queued",
  processing: "Processing",
  needs_review: "Needs review",
  failed: "Failed",
  approved: "Approved",
  dismissed: "Dismissed as duplicate",
};

export function DocumentStatus({ status, label = statusLabels[status] }: { status: Status; label?: string }) {
  return (
    <span className="document-status" data-state={status}>
      <span className="document-status-mark" aria-hidden="true" />
      {label}
    </span>
  );
}
