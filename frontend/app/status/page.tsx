import { Heading } from "@once-ui-system/core";
import { PublicPage } from "../brand";
import { ServiceStatus } from "../service-status";

export default function StatusPage() {
  return (
    <PublicPage>
      <Heading as="h1" textVariant="display-strong-xs">Service status</Heading>
      <ServiceStatus />
    </PublicPage>
  );
}
