"use client";

import { Button, Column, Drawer, Icon, Row, StyleScope, Text } from "@once-ui-system/core";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { darkWorkspaceTheme } from "../../once-ui.config";
import { Wordmark } from "../brand";
import { api } from "../workspace-api";
import { ErrorNotice } from "../workspace-components";

export function WorkspaceShell({ children, navigation, workspace, organization, accountLabel }: {
  children: ReactNode;
  navigation: ReactNode;
  workspace?: string;
  organization?: string;
  accountLabel?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerPath, setDrawerPath] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>();
  const main = useRef<HTMLElement>(null);
  const menu = useRef<HTMLButtonElement>(null);
  const returnFocus = useRef<HTMLElement>(null);
  const drawerOpen = drawerPath === pathname;

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 768px)");
    function closeOnDesktop(event: MediaQueryListEvent) {
      if (event.matches) {
        returnFocus.current = main.current;
        setDrawerPath(null);
      }
    }
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  function followDestination(event: MouseEvent) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!link || link.getAttribute("target") === "_blank") return;
    returnFocus.current = main.current;
    setDrawerPath(null);
  }

  async function signOut() {
    setPending(true);
    setError(undefined);
    try {
      await api("/session", { method: "DELETE" });
      router.replace("/login");
    } catch (failure) {
      setError(failure);
      setPending(false);
    }
  }

  const sidebar = <Column gap="16">
    {workspace && <Row className="workspace-context" gap="8" vertical="center">
      <Row className="workspace-context-icon" width="32" height="32" radius="m" center aria-hidden="true">
        <Icon name="folder" size="s" />
      </Row>
      <Column minWidth="0" gap="2">
        <Text textVariant="label-strong-s">{workspace}</Text>
        <Text textVariant="body-default-s" onBackground="neutral-medium">{organization}</Text>
      </Column>
    </Row>}
    {navigation}
  </Column>;

  return <StyleScope config={darkWorkspaceTheme} className="signed-in-workspace" background="page">
    <a className="workspace-skip" href="#workspace-content">Skip to workspace content</a>
    <Row as="header" className="workspace-header" borderBottom>
      <Row className="header-inner" vertical="center" horizontal="between" gap="8">
        <Row className="workspace-header-brand" vertical="center" gap="8">
          <div className="workspace-menu-trigger">
            <Button ref={menu} type="button" size="s" variant="secondary" prefixIcon="menu"
              aria-haspopup="dialog" aria-expanded={drawerOpen} onClick={() => {
                returnFocus.current = menu.current;
                setDrawerPath(pathname);
              }}>Menu</Button>
          </div>
          <Wordmark href="/workspaces" />
        </Row>
        <Row className="session" vertical="center" gap="8">
          {accountLabel && <Text textVariant="body-default-s" onBackground="neutral-medium">{accountLabel}</Text>}
          <Button type="button" variant="secondary" size="s" loading={pending} onClick={() => void signOut()}>Sign out</Button>
        </Row>
      </Row>
    </Row>
    <div className="workspace-shell">
      <aside className="workspace-sidebar">{sidebar}</aside>
      <main ref={main} className="workspace" id="workspace-content" tabIndex={-1}>
        {error != null && <ErrorNotice error={error} />}
        {children}
      </main>
    </div>
    <Drawer open={drawerOpen} onClose={() => setDrawerPath(null)} side="left" size="s"
      title="Workspace menu" theme="dark" className="workspace-dialog" returnFocusRef={returnFocus}>
      <div onClick={followDestination}>{sidebar}</div>
    </Drawer>
  </StyleScope>;
}
