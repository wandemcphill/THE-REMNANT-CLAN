import type { Metadata } from "next";
import { AdminDeskShell } from "@/components/admin/AdminDeskShell";
import { AdminAjoOpsClient } from "@/components/ajo/AdminAjoOpsClient";
import { createClient } from "@/lib/supabase/server";
import { isClanAdmin } from "@/lib/clan-config";
import type { Profile } from "@/types/database";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "TRC Ajo Operations Console | Admin Desk",
  description:
    "Restricted TRC Ajo financial reconciliation, risk radar, appeals review, and intervention console.",
};

export default async function AdminAjoPage() {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  const { data: profile } = user
    ? await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle()
    : { data: null };
  const canAdminIntervene = isClanAdmin((profile as Pick<Profile, "role"> | null)?.role);

  return (
    <AdminDeskShell
      nextPath="/admin/ajo"
      eyebrow="Operations · Rotational Savings"
      title="TRC Ajo Operations Console"
      description="Monitor cycle health, reconcile the TRC Coin subledger, resolve member appeals, and audit scheduled collection runs."
    >
      <AdminAjoOpsClient canAdminIntervene={canAdminIntervene} />
    </AdminDeskShell>
  );
}
