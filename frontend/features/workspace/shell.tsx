"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Folder, Menu } from "lucide-react";
import { Wordmark } from "@/components/brand";
import { ErrorNotice } from "@/components/workspace";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { api } from "@/lib/api/browser";

export function WorkspaceShell({ children, navigation, workspace, organization }: {
  children: ReactNode;
  navigation: ReactNode;
  workspace?: string;
  organization?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [drawerPath, setDrawerPath] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<unknown>();
  const main = useRef<HTMLElement>(null);
  const menu = useRef<HTMLButtonElement>(null);
  const focusContent = useRef(false);
  const drawerOpen = drawerPath === pathname;
  const directoryCurrent = pathname === "/workspaces";

  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 768px)");
    function closeOnDesktop(event: MediaQueryListEvent) {
      if (event.matches) setDrawerPath(null);
    }
    desktop.addEventListener("change", closeOnDesktop);
    return () => desktop.removeEventListener("change", closeOnDesktop);
  }, []);

  function followDestination(event: MouseEvent) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
    if (!link || link.getAttribute("target") === "_blank") return;
    focusContent.current = true;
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

  const sidebarBody = (
    <div className="workspace-sidebar-body flex min-h-0 flex-1 flex-col gap-6">
      <div className="workspace-context flex flex-col gap-1">
        {workspace && (
          <div className="flex items-center gap-2 px-2">
            <div className="workspace-context-icon flex size-8 shrink-0 items-center justify-center rounded-md" aria-hidden="true">
              <Folder className="size-4" />
            </div>
            <div className="min-w-0 space-y-0.5">
              <div className="truncate text-sm font-medium">{workspace}</div>
              <div className="truncate text-xs text-muted-foreground">{organization}</div>
            </div>
          </div>
        )}
        <WorkspaceNavLink href="/workspaces" label="Workspaces" selected={directoryCurrent} />
      </div>
      {navigation}
    </div>
  );

  return (
    <div className="signed-in-workspace bg-background text-foreground" data-theme="dark">
      <aside className="workspace-sidebar" aria-label="Workspace">
        <div className="workspace-sidebar-brand">
          <Wordmark href="/workspaces" />
        </div>
        {sidebarBody}
      </aside>
      <div className="workspace-column">
        <a className="workspace-skip" href="#workspace-content">Skip to workspace content</a>
        <header className="workspace-header">
          <div className="header-inner flex items-center justify-between gap-2">
            <div className="workspace-header-brand flex min-w-0 items-center gap-2">
              <div className="workspace-menu-trigger">
                <Button
                  ref={menu}
                  type="button"
                  size="sm"
                  variant="outline"
                  aria-haspopup="dialog"
                  aria-expanded={drawerOpen}
                  onClick={() => {
                    focusContent.current = false;
                    setDrawerPath(pathname);
                  }}
                >
                  <Menu className="size-4" aria-hidden="true" />
                  Menu
                </Button>
              </div>
              <Wordmark href="/workspaces" />
            </div>
            <div className="session flex items-center gap-2">
              <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => void signOut()}>
                {pending ? "Signing out…" : "Sign out"}
              </Button>
            </div>
          </div>
        </header>
        <main ref={main} className="workspace" id="workspace-content" tabIndex={-1}>
          {error != null && <ErrorNotice error={error} />}
          {children}
        </main>
      </div>
      <Sheet
        open={drawerOpen}
        onOpenChange={open => {
          if (open) return;
          setDrawerPath(null);
        }}
        onOpenChangeComplete={open => {
          if (open || !focusContent.current) return;
          // Keep the destination flag set until the next open. Base UI can restore
          // focus after this callback, and a cleared flag would send it back to Menu.
          main.current?.focus();
        }}
      >
        <SheetContent
          side="left"
          className="workspace-dialog w-[min(20rem,90vw)]"
          finalFocus={() => focusContent.current ? false : menu.current}
        >
          <SheetHeader>
            <SheetTitle>Workspace menu</SheetTitle>
          </SheetHeader>
          <div className="px-4 pb-4" onClick={followDestination}>{sidebarBody}</div>
        </SheetContent>
      </Sheet>
    </div>
  );
}

export function WorkspaceNavLink({ href, label, selected, icon }: {
  href: string;
  label: string;
  selected?: boolean;
  icon?: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={selected ? "page" : undefined}
      className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm no-underline text-inherit hover:bg-muted"
    >
      {icon}
      <span className="truncate">{label}</span>
    </Link>
  );
}
