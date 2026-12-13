"use client";

import { Button, Column, Feedback, Heading, Icon, Row, SmartLink, StyleScope, Text } from "@once-ui-system/core";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { darkWorkspaceTheme } from "../../once-ui.config";
import { Wordmark } from "../brand";
import { api, errorMessage, jsonBody, type Identity } from "../workspace-api";
import { DocumentStatus, WorkspaceInput } from "../workspace-components";
import styles from "./login.module.css";

function InvoicePreview() {
  return <Column as="aside" className={styles.hero} aria-labelledby="sign-in-preview-title" border radius="xl">
    <Column className={styles.heroContent} gap="24">
      <Column gap="12">
        <Heading as="h2" id="sign-in-preview-title" textVariant="display-strong-l" className={styles.heroTitle}>
          Upload the document. Skip the typing.
        </Heading>
        <Text onBackground="neutral-medium">
          Paperstride extracts fields from PDFs and Word documents. Review the prefilled values against the source in your workspace.
        </Text>
      </Column>
      <Column as="figure" className={styles.preview} border radius="l" aria-labelledby="sign-in-example">
        <Row as="figcaption" horizontal="between" vertical="center" wrap gap="8" padding="16" borderBottom id="sign-in-example">
          <Row gap="8" vertical="center">
            <Icon name="document" size="xs" onBackground="brand-medium" aria-hidden="true" />
            <Text textVariant="label-strong-s">Field extraction example</Text>
          </Row>
          <DocumentStatus status="needs_review" />
        </Row>
        <div className={styles.previewBody}>
          <Column as="section" aria-labelledby="sign-in-source" className={styles.source} padding="12" gap="12">
            <Row horizontal="between" wrap gap="4">
              <Text id="sign-in-source" textVariant="label-strong-s">Original PDF</Text>
              <Text textVariant="body-default-s" onBackground="neutral-medium">Page 1</Text>
            </Row>
            <Column theme="light" className={styles.paper} padding="16" radius="s" gap="16">
              <Column gap="4">
                <Text textVariant="body-strong-s">Example Supply Co.</Text>
                <Text textVariant="body-default-s" onBackground="neutral-medium">Invoice INV-0042</Text>
              </Column>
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
            </Column>
          </Column>
          <Column as="section" aria-labelledby="sign-in-prefill" className={styles.extracted} background="surface" padding="16" gap="12">
            <Heading as="h3" id="sign-in-prefill" textVariant="heading-strong-s">Prefilled fields</Heading>
            <dl className={styles.sampleFields}>
              <div><dt>Vendor</dt><dd>Example Supply Co.</dd></div>
              <div><dt>Invoice number</dt><dd>INV-0042</dd></div>
              <div><dt>Invoice date</dt><dd>Jan 15, 2026</dd></div>
              <div><dt>Due date</dt><dd>Feb 14, 2026</dd></div>
            </dl>
            <Column gap="8" className={styles.evidence}>
              <Row gap="8" vertical="center">
                <Icon name="document" size="xs" onBackground="brand-medium" aria-hidden="true" />
                <Text textVariant="body-default-s" onBackground="brand-medium">Source: page 1</Text>
              </Row>
              <dl className={styles.total}>
                <dt>Grand total</dt><dd>125.40 USD</dd>
              </dl>
            </Column>
          </Column>
        </div>
      </Column>
    </Column>
  </Column>;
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

  return <StyleScope config={darkWorkspaceTheme} className={`sign-in-page ${styles.shell}`}>
    <main className={styles.layout}>
      <Column className={styles.account} gap="24">
        <Wordmark />
        <Column className={styles.formContent} gap="24">
          <Column gap="8">
            <Heading as="h1" textVariant="display-strong-l" className={styles.formTitle}>Sign in</Heading>
            <Text onBackground="neutral-medium">Use your organization account to open your workspace.</Text>
          </Column>
          <form onSubmit={signIn} aria-busy={pending}>
            <Column gap="16">
              <WorkspaceInput id="email" name="email" label="Email address" type="email" autoComplete="username"
                maxLength={254} required disabled={pending} />
              <WorkspaceInput id="password" name="password" label="Password" type="password" autoComplete="current-password"
                maxLength={128} required disabled={pending} />
              {error != null && <Feedback role="alert" tone="danger" title={errorMessage(error)} />}
              <Button type="submit" fillWidth size="l" loading={pending} suffixIcon="arrowRight">Sign in</Button>
            </Column>
          </form>
          <Text textVariant="body-default-s" onBackground="neutral-medium">
            Need access? Contact your workspace administrator.
          </Text>
        </Column>
        <Row><SmartLink href="/status" className={styles.statusLink}>Service status</SmartLink></Row>
      </Column>
      <InvoicePreview />
    </main>
  </StyleScope>;
}
