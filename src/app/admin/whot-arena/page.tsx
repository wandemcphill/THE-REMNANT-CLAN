import { AdminDeskShell } from "@/components/admin/AdminDeskShell";
import { AdminWhotDeskClient } from "@/components/admin/AdminWhotDeskClient";

export const dynamic = "force-dynamic";

export default async function AdminWhotArenaPage() {
  return (
    <AdminDeskShell
      nextPath="/admin/whot-arena"
      eyebrow="Operations · TRC WHOT ARENA"
      title="WHOT ARENA Operations"
      description="Online switch, paid-table gate and stake tiers, escrow and settlement health, paid-play eligibility, suspensions, and disputes."
    >
      <AdminWhotDeskClient />
    </AdminDeskShell>
  );
}
