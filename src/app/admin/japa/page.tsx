import { AdminDeskShell } from "@/components/admin/AdminDeskShell";
import { AdminJapaDeskClient } from "@/components/admin/AdminJapaDeskClient";

export const dynamic = "force-dynamic";

export default async function AdminJapaPage() {
  return (
    <AdminDeskShell
      nextPath="/admin/japa"
      eyebrow="Operations · JAPA"
      title="JAPA desk"
      description="Review in-game feedback, pause a member's JAPA access with a written reason, and see opt-in performance events. JAPA never touches TRC Coin."
    >
      <AdminJapaDeskClient />
    </AdminDeskShell>
  );
}