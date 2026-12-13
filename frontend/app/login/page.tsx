"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { FileText } from "lucide-react";
import { Wordmark } from "@/components/brand";
import { DocumentStatus, WorkspaceInput } from "@/components/workspace";
import { Alert, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { api, errorMessage, jsonBody } from "@/lib/api/browser";
import type { Identity } from "@/lib/api/types";
import styles from "./login.module.css";

function InvoicePreview() {
  return (
    <aside className={styles.hero} aria-labelledby="sign-in-preview-title">
      <div className={styles.heroContent}>
        <div className="space-y-3">
          <h2 id="sign-in-preview-title" className={styles.heroTitle}>
            Upload the document. Skip the typing.
          </h2>
          <p className="m-0 text-muted-foreground">
            Paperstride extracts fields from PDFs and Word documents. Review the prefilled values against the source in your workspace.
          </p>
        </div>
        <figure className={styles.preview} aria-labelledby="sign-in-example">
          <figcaption className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-4" id="sign-in-example">
            <span className="inline-flex items-center gap-2 text-sm font-semibold">
              <FileText className="size-3.5 text-primary" aria-hidden="true" />
              Field extraction example
            </span>
            <DocumentStatus status="needs_review" />
          </figcaption>
          <div className={styles.previewBody}>
            <section aria-labelledby="sign-in-source" className={styles.source}>
              <div className="flex flex-wrap justify-between gap-1">
                <span id="sign-in-source" className="text-sm font-semibold">Original PDF</span>
                <span className="text-sm text-muted-foreground">Page 1</span>
              </div>
              <div className={`${styles.paper} space-y-4 rounded-md bg-white p-4 text-neutral-900`}>
                <div className="space-y-1">
                  <div className="font-semibold">Example Supply Co.</div>
                  <div className="text-sm text-neutral-600">Invoice INV-0042</div>
                </div>
                <dl className={styles.sampleFields}>
                  <div><dt>Invoice date</dt><dd>Jan 15, 2026</dd></div>
                  <div><dt>Due date</dt><dd>Feb 14, 2026</dd></div>
                </dl>
                <dl className={styles.lineItems}>
                  <div><dt>Subtotal</dt><dd>100.00</dd></div>
                  <div><dt>Tax</dt><dd>25.40</dd></div>
                </dl>
                <dl className={styles.total}>
                  <dt>Grand total</dt><dd>125.40 USD</dd>
                </dl>
              </div>
            </section>
            <section aria-labelledby="sign-in-prefill" className={`${styles.extracted} space-y-3 bg-card p-4`}>
              <h3 id="sign-in-prefill" className="m-0 text-base font-semibold">Prefilled fields</h3>
              <dl className={styles.sampleFields}>
                <div><dt>Vendor</dt><dd>Example Supply Co.</dd></div>
                <div><dt>Invoice number</dt><dd>INV-0042</dd></div>
                <div><dt>Invoice date</dt><dd>Jan 15, 2026</dd></div>
                <div><dt>Due date</dt><dd>Feb 14, 2026</dd></div>
              </dl>
              <div className={`${styles.evidence} space-y-2`}>
                <div className="inline-flex items-center gap-2 text-sm text-primary">
                  <FileText className="size-3.5" aria-hidden="true" />
                  Source: page 1
                </div>
                <dl className={styles.total}>
                  <dt>Grand total</dt><dd>125.40 USD</dd>
                </dl>
              </div>
            </section>
          </div>
        </figure>
      </div>
    </aside>
  );
}

export default function Login() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>();

  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setPending(true);
    setError(undefined);
    try {
      await api<Identity>("/session", jsonBody({
        email: fields.get("email"),
        password: fields.get("password"),
      }));
      const token = new URLSearchParams(window.location.hash.slice(1)).get("invite");
      if (token && /^[A-Za-z0-9_-]{43}$/.test(token)) {
        router.replace(`/workspaces#invite=${token}`);
      } else {
        router.replace("/workspaces");
      }
    } catch (failure) {
      setError(failure);
      setPending(false);
    }
  }

  return (
    <div className={`sign-in-page ${styles.shell}`} data-theme="dark">
      <main className={styles.layout}>
        <div className={styles.account}>
          <Wordmark />
          <div className={styles.formContent}>
            <div className="space-y-2">
              <h1 className={styles.formTitle}>Sign in</h1>
              <p className="m-0 text-muted-foreground">Use your organization account to open your workspace.</p>
            </div>
            <form onSubmit={signIn} aria-busy={pending} className="mt-6 space-y-4">
              <WorkspaceInput id="email" name="email" label="Email address" type="email" autoComplete="username"
                maxLength={254} required disabled={pending} />
              <WorkspaceInput id="password" name="password" label="Password" type="password" autoComplete="current-password"
                maxLength={128} required disabled={pending} />
              {error != null && <Alert variant="destructive"><AlertTitle>{errorMessage(error)}</AlertTitle></Alert>}
              <Button type="submit" className="w-full" size="lg" disabled={pending}>
                {pending ? "Signing in…" : "Sign in"}
              </Button>
            </form>
            <p className="mt-6 text-sm text-muted-foreground">
              Need access? Contact your workspace administrator.
            </p>
          </div>
          <div>
            <Link href="/status" className={styles.statusLink}>Service status</Link>
          </div>
        </div>
        <InvoicePreview />
      </main>
    </div>
  );
}
