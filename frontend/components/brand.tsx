import Image from "next/image";
import Link from "next/link";
import type { ReactNode } from "react";
import mark from "@/app/icon.png";

export const productName = "Paperstride";

export function Wordmark({ href }: { href?: string }) {
  const content = (
    <>
      <Image src={mark} alt="" width={28} height={28} className="block size-7" />
      <span className="text-lg font-semibold tracking-tight">{productName}</span>
    </>
  );
  if (href) {
    return <Link href={href} className="wordmark inline-flex items-center gap-2 no-underline text-inherit">{content}</Link>;
  }
  return <span className="wordmark inline-flex items-center gap-2">{content}</span>;
}

export function PublicPage({ children }: { children: ReactNode }) {
  return (
    <main className="public-page flex min-h-dvh w-full items-center justify-center p-6">
      <div className="flex w-full max-w-md flex-col gap-5">
        <Wordmark />
        <div className="public-panel flex flex-col gap-6 rounded-2xl border border-border bg-card p-8 max-xs:p-5">
          {children}
        </div>
      </div>
    </main>
  );
}
