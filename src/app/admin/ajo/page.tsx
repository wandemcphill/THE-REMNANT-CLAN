import type { Metadata } from "next";
import { AdminDeskShell } from "@/components/admin/AdminDeskShell";
import { AdminAjoOpsClient } from "@/components/ajo/AdminAjoOpsClient";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "TRC Ajo Operations Console | Admin Desk",
  description:
    "Restricted TRC Ajo financial reconciliation, risk radar, appeals review, and intervention console.",
};

export default async function AdminAjoPage() {
  return (
    <AdminDeskShell
      nextPath="/admin/ajo"
      eyebrow="Operations · Rotational Savings"
      title="TRC Ajo Operations Console"
      description="Monitor cycle health, reconcile the TRC Coin subledger, resolve member appeals, and audit scheduled collection runs."
    >
      <AdminAjoOpsClient />
    </AdminDeskShell>
  );
}
