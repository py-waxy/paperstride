import type { Metadata } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import { ThemeInit, ThemeProvider, ToastProvider } from "@once-ui-system/core";
import { LayoutProvider } from "@once-ui-system/core/next";
import { workspaceTheme } from "../once-ui.config";
import { productName } from "./brand";
import "./styles.css";
import "@once-ui-system/core/css/tokens.css";
import "@once-ui-system/core/css/styles.css";

const geist = localFont({ src: "./fonts/Geist-Variable.woff2", weight: "100 900", variable: "--font-geist", display: "swap" });

export const metadata: Metadata = { title: productName };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={geist.variable} suppressHydrationWarning>
      <head><ThemeInit config={workspaceTheme} /></head>
      <body>
        <ThemeProvider {...workspaceTheme} persistence="none">
          <LayoutProvider><ToastProvider>{children}</ToastProvider></LayoutProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
