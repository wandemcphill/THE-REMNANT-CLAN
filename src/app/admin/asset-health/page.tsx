import type { Metadata } from "next";
import { AdminDeskShell } from "@/components/admin/AdminDeskShell";
import { AdminAssetHealthDeskClient } from "@/components/admin/AdminAssetHealthDeskClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Asset Health Diagnostics · TRC Admin",
  robots: { index: false, follow: false },
};

export default function AdminAssetHealthPage() {
  return (
    <AdminDeskShell
      eyebrow="Admin"
      title="Game Asset & Character Health"
      description="Canonical asset register, binary audit report, character role standards, and live runtime telemetry."
      nextPath="/admin/asset-health"
    >
      <AdminAssetHealthDeskClient />
    </AdminDeskShell>
  );
}
