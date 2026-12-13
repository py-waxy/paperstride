"use client";

import Link from "next/link";
import type { InputHTMLAttributes, ReactNode, Ref, SelectHTMLAttributes } from "react";
import { ArrowUpRight, Download, LoaderCircle } from "lucide-react";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DocumentStatus, statusLabels } from "@/components/document-status";
import { ApiError, type FieldName } from "@/lib/api/types";
import { errorMessage } from "@/lib/api/browser";
import { cn } from "@/lib/utils";

export { DocumentStatus, statusLabels };

export const invoiceFields = [
  { name: "vendor", label: "Vendor", type: "text" },
  { name: "invoice_number", label: "Invoice number", type: "text" },
  { name: "invoice_date", label: "Invoice date", type: "date" },
  { name: "due_date", label: "Due date", type: "date" },
  { name: "currency", label: "Currency", type: "text" },
  { name: "invoice_total", label: "Grand total", type: "text" },
] as const satisfies ReadonlyArray<{ name: FieldName; label: string; type: string }>;

type WorkspaceInputProps = InputHTMLAttributes<HTMLInputElement> & {
  label: string;
  description?: string;
};

export function WorkspaceInput({
  id,
  label,
  description,
  type,
  placeholder,
  className,
  ...props
}: WorkspaceInputProps) {
  // Native date inputs show a format hint even when empty. Keep the
  // label above it in the unfocused state with a non-empty placeholder.
  return (
    <div className={cn("workspace-field grid gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type}
        placeholder={type === "date" ? " " : placeholder}
        {...props}
      />
      {description ? <p className="text-xs text-muted-foreground">{description}</p> : null}
    </div>
  );
}

export function WorkspaceSelect({
  id,
  label,
  children,
  className,
  ...props
}: SelectHTMLAttributes<HTMLSelectElement> & { label: string; children: ReactNode }) {
  return (
    <div className={cn("workspace-field grid gap-1.5", className)}>
      <Label htmlFor={id}>{label}</Label>
      <select
        id={id}
        className="workspace-select h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 text-base text-foreground outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm"
        {...props}
      >
        {children}
      </select>
    </div>
  );
}

export function WorkspacePageHeader({ title, description, children, featured, headingRef, headingTabIndex, headingClassName }: {
  title: string;
  description?: string;
  children?: ReactNode;
  featured?: boolean;
  headingRef?: Ref<HTMLHeadingElement>;
  headingTabIndex?: number;
  headingClassName?: string;
}) {
  return (
    <div className="workspace-page-heading flex w-full flex-col items-stretch gap-3 md:flex-row md:items-center md:justify-between md:gap-4" data-featured={featured || undefined}>
      <div className="min-w-0 space-y-1">
        <h1
          ref={headingRef}
          tabIndex={headingTabIndex}
          className={cn("m-0", headingClassName)}
        >
          {title}
        </h1>
        {description ? <p className="m-0 text-muted-foreground">{description}</p> : null}
      </div>
      {children}
    </div>
  );
}

export function OriginalLink({ href, format }: { href: string; format: "pdf" | "docx" }) {
  const inline = format === "pdf";
  return (
    <a
      className="original-link inline-flex items-center gap-1"
      href={href}
      target={inline ? "_blank" : undefined}
      rel={inline ? "noreferrer" : undefined}
    >
      {inline ? "Open original" : "Download original"}
      {inline ? <ArrowUpRight className="size-3.5" aria-hidden="true" /> : <Download className="size-3.5" aria-hidden="true" />}
    </a>
  );
}

export function Loading({ children = "Loading…" }: { children?: ReactNode }) {
  return (
    <div role="status" className="flex items-center gap-3 rounded-lg border border-border bg-card p-4">
      <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
      <span>{children}</span>
    </div>
  );
}

export function ErrorNotice({ error, onRetry, title }: { error: unknown; onRetry?: () => void; title?: string }) {
  const expired = error instanceof ApiError && error.status === 401;
  const message = errorMessage(error);
  return (
    <Alert variant="destructive">
      <AlertTitle>{title ?? message}</AlertTitle>
      {title ? <AlertDescription>{message}</AlertDescription> : null}
      <AlertAction>
        {expired ? (
          <Link href="/login" className={buttonVariants({ variant: "outline", size: "sm" })}>Sign in</Link>
        ) : onRetry ? (
          <Button type="button" variant="outline" size="sm" onClick={onRetry}>Try again</Button>
        ) : null}
      </AlertAction>
    </Alert>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <div role="status" className="rounded-lg border border-border bg-card p-5 text-muted-foreground">
      {children}
    </div>
  );
}
