import { PageFrame } from "@/components/layout/PageChrome";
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

  if (!user) redirect("/auth?next=/admin/audience&mode=login");

  const { data: me } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (!me || !isClanAdmin((me as Profile).role)) {
    redirect("/");
  }

  const [
    { data: crmRows },
    { data: allProfiles },
    { data: affiliateMemberships },
  ] = await Promise.all([
    supabase
      .from("member_audience_crm")
      .select(
        "*, member:profiles!member_audience_crm_user_id_fkey(username, display_name, city, country, state_of_origin)"
      )
      .order("updated_at", { ascending: false }),
    supabase
      .from("profiles")
      .select("id, username, display_name, city, country, state_of_origin, role"),
    supabase
      .from("affiliate_community_members")
      .select(
        "affiliate_id, user_id, affiliate:affiliate_communities(id, slug, community_name)"
      ),
  ]);

  const profilesList = (allProfiles || []) as Pick<
    Profile,
    "id" | "username" | "display_name" | "city" | "country" | "state_of_origin" | "role"
  >[];

  return (
    
    <PageFrame>
    <AudienceInsightsClient
      rows={
        (crmRows || []) as (MemberAudienceCrm & {
          member?: Pick<
            Profile,
            "username" | "display_name" | "city" | "country" | "state_of_origin"
          >;
        })[]
      }
      allProfiles={profilesList}
      affiliateMemberships={
        (affiliateMemberships || []).map((r) => ({
          affiliate_id: r.affiliate_id as string,
          user_id: r.user_id as string,
          affiliate: (r.affiliate as unknown as {
            id: string;
            slug: string;
            community_name: string;
          } | null) ?? null,
        }))
      }
      totalRegistered={profilesList.length}
      viewerRole={(me as Profile).role}
    />
    </PageFrame>
  );
}
