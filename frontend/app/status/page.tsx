import { PublicPage } from "@/components/brand";
import { ServiceStatus } from "@/components/service-status";

export default function StatusPage() {
  return (
    <PublicPage>
      <h1 className="m-0 text-2xl font-semibold tracking-tight">Service status</h1>
      <ServiceStatus />
    </PublicPage>
  );
}
