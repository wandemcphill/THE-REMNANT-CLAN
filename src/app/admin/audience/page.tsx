import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AudienceInsightsClient } from "@/components/admin/AudienceInsightsClient";
import { isClanAdmin } from "@/lib/clan-config";
import type { MemberAudienceCrm, Profile } from "@/types/database";

export default async function AdminAudiencePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/auth");

  const { data: me } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (!me || !isClanAdmin((me as Profile).role)) {
    redirect("/");
  }

  const [{ data: crmRows }, { count: totalRegistered }] = await Promise.all([
    supabase
      .from("member_audience_crm")
      .select(
        "*, member:profiles!member_audience_crm_user_id_fkey(username, display_name, city, country)"
      )
      .order("updated_at", { ascending: false }),
    supabase.from("profiles").select("id", { count: "exact", head: true }),
  ]);

  return (
    <AudienceInsightsClient
      rows={(crmRows || []) as (MemberAudienceCrm & {
        member?: Pick<Profile, "username" | "display_name" | "city" | "country">;
      })[]}
      totalRegistered={totalRegistered ?? 0}
    />
  );
}
