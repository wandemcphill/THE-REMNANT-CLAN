import { AdminDeskShell } from "@/components/admin/AdminDeskShell";
import { AdminConnectionsDeskClient } from "@/components/admin/AdminConnectionsDeskClient";

export const dynamic = "force-dynamic";

export default async function AdminConnectionsPage() {
  return (
    <AdminDeskShell
      nextPath="/admin/connections"
      eyebrow="Operations · Trust & Safety"
      title="Connections Desk"
      description="Aggregate analytics, media moderation, reports, verification reviews, products, the question bank and Blueprint settings, all with an audit trail."
    >
      <AdminConnectionsDeskClient />
    </AdminDeskShell>
  );
}
