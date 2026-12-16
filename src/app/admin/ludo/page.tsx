import { AdminDeskShell } from "@/components/admin/AdminDeskShell";
import { AdminLudoDeskClient } from "@/components/admin/AdminLudoDeskClient";

export const dynamic = "force-dynamic";

export default async function AdminLudoPage() {
  return (
    <AdminDeskShell
      nextPath="/admin/ludo"
      eyebrow="Operations · TRC Ludo 3D"
      title="Ludo Operations & Revenue"
      description="Rulesets, fees and revenue/treasury/burn allocation, themes, live matches, rooms, tournaments, suspensions and the audited ledger trail."
    >
      <AdminLudoDeskClient />
    </AdminDeskShell>
  );
}
