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

  const { data: me } = await supabase.rpc("trc_get_my_profile");

  if (!me || !isClanAdmin((me as unknown as Profile).role)) {
    redirect("/");
  }

  const [
    { data: crmRows },
    { data: allProfiles, error: profilesError },
    { data: affiliateMemberships },
  ] = await Promise.all([
    supabase
      .from("member_audience_crm")
      .select("*")
      .order("updated_at", { ascending: false }),
    supabase.rpc("trc_admin_list_profiles"),
    supabase
      .from("affiliate_community_members")
      .select(
        "affiliate_id, user_id, affiliate:affiliate_communities(id, slug, community_name)"
      ),
  ]);

  if (profilesError) {
    throw new Error("Unable to load the administrator profile roster");
  }

  const profilesList = (allProfiles || []) as unknown as Profile[];
  const profileById = new Map(profilesList.map((profile) => [profile.id, profile]));
  const crmRowsWithMembers = (crmRows || []).map((row) => ({
    ...row,
    member: profileById.get(row.user_id) ?? null,
  }));

  return (
    
    <PageFrame>
    <AudienceInsightsClient
      rows={
        crmRowsWithMembers as (MemberAudienceCrm & {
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
      viewerRole={(me as unknown as Profile).role}
    />
    </PageFrame>
  );
}
