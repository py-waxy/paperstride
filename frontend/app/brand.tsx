import type { ReactNode } from "react";
import { Column, Logo } from "@once-ui-system/core";
import mark from "./icon.png";

export const productName = "Paperstride";

export function Wordmark({ href }: { href?: string }) {
  return <Logo className="wordmark" size="m" text={productName} icon={mark.src} href={href} />;
}

export function PublicPage({ children }: { children: ReactNode }) {
  return <Column as="main" className="public-page" fillWidth center padding="24">
    <Column maxWidth="28rem" gap="20">
      <Wordmark />
      <Column className="public-panel" gap="24" padding="32" background="surface" border radius="l"
        xs={{ padding: "20" }}>
        {children}
      </Column>
    </Column>
  </Column>;
}
