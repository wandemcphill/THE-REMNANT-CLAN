import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import { ReferralsHubClient } from "@/components/referrals/ReferralsHubClient";
import type { Profile } from "@/types/database";

export default async function ReferralsPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Private referral counters and referrer IDs are served through authenticated,
  // field-minimized RPCs instead of direct profile-table queries.
  const { data: topRecruiters } = user
    ? await supabase.rpc("trc_list_referral_leaderboard")
    : { data: [] };

  let currentUser: Profile | null = null;
  let myInvites: Pick<
    Profile,
    "id" | "username" | "display_name" | "avatar_url" | "created_at"
  >[] = [];

  if (user) {
    const [{ data: me, error: meError }, { data: invites, error: invitesError }] = await Promise.all([
      supabase.rpc("trc_get_my_profile"),
      supabase.rpc("trc_list_my_referrals"),
    ]);
    if (meError || invitesError) {
      throw new Error("Unable to load your referral information");
    }
    currentUser = (me as unknown as Profile | null) ?? null;
    myInvites = (invites || []) as unknown as typeof myInvites;
  }

  return (
    
    <PageFrame>
    <ReferralsHubClient
      currentUser={currentUser}
      topRecruiters={topRecruiters || []}
      myInvites={myInvites}
    />
    </PageFrame>
  );
}
