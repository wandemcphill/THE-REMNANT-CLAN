import { AdminDeskShell } from "@/components/admin/AdminDeskShell";
import { AdminBoxingDeskClient } from "@/components/admin/AdminBoxingDeskClient";

export const dynamic = "force-dynamic";

export default async function AdminBoxingPage() {
  return (
    <AdminDeskShell
      nextPath="/admin/boxing"
      eyebrow="Operations · TRC Arena"
      title="TRC Boxing Championship Controls"
      description="Server-authoritative shop catalog prices, live TRC Coin purchase gate, tournament safety flags, and pricing audit trail."
    >
      <AdminBoxingDeskClient />
    </AdminDeskShell>
  );
}
