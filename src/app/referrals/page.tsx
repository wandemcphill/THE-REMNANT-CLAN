import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import { ReferralsHubClient } from "@/components/referrals/ReferralsHubClient";
import type { Profile } from "@/types/database";

export default async function ReferralsPage() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Referral counts and loyalty points are hidden from anon (PRD section 3), so the
  // recruiter board is shown to signed-in members only.
  const { data: topRecruiters } = user
    ? await supabase
        .from("profiles")
        .select(
          "id, username, display_name, avatar_url, role, is_verified, referrals_count, loyalty_points"
        )
        .gt("referrals_count", 0)
        .order("referrals_count", { ascending: false })
        .order("loyalty_points", { ascending: false })
        .limit(15)
    : { data: [] };

  let currentUser: Profile | null = null;
  let myInvites: Pick<
    Profile,
    "id" | "username" | "display_name" | "avatar_url" | "created_at"
  >[] = [];

  if (user) {
    const [{ data: me }, { data: invites }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase
        .from("profiles")
        .select("id, username, display_name, avatar_url, created_at")
        .eq("referred_by", user.id)
        .order("created_at", { ascending: false })
        .limit(25),
    ]);
    currentUser = (me as Profile | null) ?? null;
    myInvites = invites || [];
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
