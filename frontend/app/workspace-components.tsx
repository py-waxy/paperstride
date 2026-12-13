"use client";

import type { ReactNode } from "react";
import { Button, Column, Feedback, Heading, Icon, Input, type InputProps, Row, Spinner, Text } from "@once-ui-system/core";
import { ApiError, errorMessage, type FieldName, type Status } from "./workspace-api";

export const invoiceFields = [
  { name: "vendor", label: "Vendor", type: "text" },
  { name: "invoice_number", label: "Invoice number", type: "text" },
  { name: "invoice_date", label: "Invoice date", type: "date" },
  { name: "due_date", label: "Due date", type: "date" },
  { name: "currency", label: "Currency", type: "text" },
  { name: "invoice_total", label: "Grand total", type: "text" },
] as const satisfies ReadonlyArray<{ name: FieldName; label: string; type: string }>;

export function WorkspaceInput({ type, placeholder, className, ...props }: InputProps) {
  // Native date inputs show a format hint even when empty. Keep the
  // Once UI label above it in the unfocused state.
  return <Input focusRing {...props} className={className ? `workspace-field ${className}` : "workspace-field"}
    type={type} placeholder={type === "date" ? " " : placeholder} />;
}

export function WorkspacePageHeader({ title, description, children, featured }: {
  title: string;
  description?: string;
  children?: ReactNode;
  featured?: boolean;
}) {
  return <Row className="workspace-page-heading" fillWidth data-featured={featured || undefined}
    horizontal="between" vertical="center" gap="16" wrap>
    <Column gap="8" minWidth="0">
      <Heading as="h1" textVariant="display-strong-m">{title}</Heading>
      {description && <Text textVariant="body-default-m" onBackground="neutral-medium">{description}</Text>}
    </Column>
    {children}
  </Row>;
}

export const statusLabels: Record<Status, string> = {
  queued: "Queued", processing: "Processing", needs_review: "Needs review", failed: "Failed", approved: "Approved",
  dismissed: "Dismissed as duplicate",
};

export function DocumentStatus({ status, label = statusLabels[status] }: { status: Status; label?: string }) {
  return <span className="document-status" data-state={status}>
    <span className="document-status-mark" aria-hidden="true" />{label}
  </span>;
}

export function OriginalLink({ href, format }: { href: string; format: "pdf" | "docx" }) {
  const inline = format === "pdf";
  // Let the browser follow the authorized file response and honor its disposition.
  return <a className="original-link" href={href} target={inline ? "_blank" : undefined} rel={inline ? "noreferrer" : undefined}>
    {inline ? "Open original" : "Download original"}
    <Icon name={inline ? "arrowUpRight" : "download"} size="xs" aria-hidden="true" />
  </a>;
}

export function Loading({ children = "Loading…" }: { children?: ReactNode }) {
  return <Row role="status" background="page" border radius="m" padding="16" vertical="center" gap="12">
    <Spinner size="s" aria-hidden="true" /><Text>{children}</Text>
  </Row>;
}

export function ErrorNotice({ error, onRetry, title }: { error: unknown; onRetry?: () => void; title?: string }) {
  const expired = error instanceof ApiError && error.status === 401;
  const message = errorMessage(error);
  return <Feedback role="alert" tone="danger" title={title ?? message} description={title ? message : undefined}>
    {expired ? <Button href="/login" variant="secondary" size="s">Sign in</Button> :
      onRetry && <Button type="button" variant="secondary" size="s" onClick={onRetry}>Try again</Button>}
  </Feedback>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <Column role="status" background="page" border radius="m" padding="20" onBackground="neutral-medium">
    {children}
  </Column>;
}
