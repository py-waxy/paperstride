import type { Metadata } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import { productName } from "@/components/brand";
import { cn } from "@/lib/utils";
import "./globals.css";

const geist = localFont({
  src: "./fonts/Geist-Variable.woff2",
  weight: "100 900",
  variable: "--font-geist",
  display: "swap",
});

export const metadata: Metadata = { title: productName };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      data-theme="light"
      className={cn("font-sans", geist.variable)}
      suppressHydrationWarning
      style={{ ["--font-sans" as string]: "var(--font-geist), system-ui, sans-serif" }}
    >
      <body>{children}</body>
    </html>
  );
}
