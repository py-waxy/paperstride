"use client";

import { useEffect, useState } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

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
    <div className="flex flex-col gap-4" aria-busy={status === "checking"}>
      {status === "ready" && (
        <Alert role="status">
          <AlertTitle>Services are ready</AlertTitle>
          <AlertDescription>The API and database are connected.</AlertDescription>
        </Alert>
      )}
      {status === "unavailable" && (
        <Alert variant="destructive">
          <AlertTitle>Services are unavailable</AlertTitle>
          <AlertDescription>Start the local services and check again.</AlertDescription>
        </Alert>
      )}
      <div>
        <Button
          type="button"
          variant="outline"
          disabled={status === "checking"}
          onClick={() => {
            setStatus("checking");
            setAttempt(attempt + 1);
          }}
        >
          {status === "checking" ? "Checking the connection…" : "Check again"}
        </Button>
      </div>
    </div>
  );
}
