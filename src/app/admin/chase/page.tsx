import { AdminChaseDeskClient } from "@/components/admin/AdminChaseDeskClient";
import { AdminDeskShell } from "@/components/admin/AdminDeskShell";

export const dynamic = "force-dynamic";

export default async function AdminChasePage() {
  return (
    <AdminDeskShell
      nextPath="/admin/chase"
      eyebrow="Operations · CHASE Game"
      title="CHASE Operations & Question Bank"
      description="Manage approved CHASE questions, future-match scoring defaults, challenge reports and audited match disputes."
    >
      <AdminChaseDeskClient />
    </AdminDeskShell>
  );
}
