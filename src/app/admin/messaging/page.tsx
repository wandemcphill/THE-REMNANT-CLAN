import { AdminDeskShell } from "@/components/admin/AdminDeskShell";
import { AdminMessagingDeskClient } from "@/components/admin/AdminMessagingDeskClient";

export const dynamic = "force-dynamic";

export default async function AdminMessagingPage() {
  return (
    <AdminDeskShell
      nextPath="/admin/messaging"
      eyebrow="Operations · Communications & Burn"
      title="Progressive DM Access & Coin Burn"
      description="Configure Stage 0-4 quotas, paid pass bundles, abuse reports and live TRC Coin burn reconciliation."
    >
      <AdminMessagingDeskClient />
    </AdminDeskShell>
  );
}
