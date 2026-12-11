import { AdminDeskShell } from "@/components/admin/AdminDeskShell";
import { AdminProgressionDeskClient } from "@/components/admin/AdminProgressionDeskClient";

export const dynamic = "force-dynamic";

export default async function AdminProgressionPage() {
  return (
    <AdminDeskShell
      nextPath="/admin/progression"
      eyebrow="Operations · Competitive Progression"
      title="Player Level 0-70 & Gifter Tiers"
      description="Configure Glicko-2 qualification gates, anti-boosting caps, gifter recognition thresholds and seasonal standings."
    >
      <AdminProgressionDeskClient />
    </AdminDeskShell>
  );
}
