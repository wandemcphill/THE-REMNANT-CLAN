import { AdminDeskShell } from "@/components/admin/AdminDeskShell";
import { AdminPenaltyClashDeskClient } from "@/components/admin/AdminPenaltyClashDeskClient";

export const dynamic = "force-dynamic";

export default async function AdminPenaltyClashPage() {
  return (
    <AdminDeskShell
      nextPath="/admin/penalty-clash"
      eyebrow="Operations · TRC Arena"
      title="Penalty Clash Controls"
      description="Fees, the career charging model, tournament formats and sizes, ranked eligibility and rules, with a full audit trail."
    >
      <AdminPenaltyClashDeskClient />
    </AdminDeskShell>
  );
}
