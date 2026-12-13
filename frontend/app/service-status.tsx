"use client";

import { useEffect, useState } from "react";
import { Button, Column, Feedback, Row } from "@once-ui-system/core";

type Status = "checking" | "ready" | "unavailable";

export function ServiceStatus() {
  const [status, setStatus] = useState<Status>("checking");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 5000);
    let active = true;

    async function check() {
      try {
        const response = await fetch("/api/health", {
          cache: "no-store",
          signal: controller.signal,
        });
        const result = response.ok ? await response.json() : null;
        if (active) {
          setStatus(result?.status === "ok" ? "ready" : "unavailable");
        }
      } catch {
        if (active) setStatus("unavailable");
      } finally {
        window.clearTimeout(timeout);
      }
    }

    void check();
    return () => {
      active = false;
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [attempt]);

  return (
    <Column gap="16" aria-busy={status === "checking"}>
      {status === "ready" &&
        <Feedback role="status" tone="success" title="Services are ready" description="The API and database are connected." />}
      {status === "unavailable" &&
        <Feedback role="alert" tone="danger" title="Services are unavailable" description="Start the local services and check again." />}
      <Row>
        <Button type="button" variant="secondary" loading={status === "checking"}
          onClick={() => {
            setStatus("checking");
            setAttempt(attempt + 1);
          }}>
          {status === "checking" ? "Checking the connection…" : "Check again"}
        </Button>
      </Row>
    </Column>
  );
}
