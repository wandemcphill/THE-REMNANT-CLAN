import { PageFrame } from "@/components/layout/PageChrome";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ContestantSpotlightClient } from "@/components/battles/ContestantSpotlightClient";
import { fetchPublicTikTokProfile } from "@/lib/tiktok-stats";
import { isClanStaff } from "@/lib/clan-config";
import type { BoxApplication, BoxEvent, Profile } from "@/types/database";

export default async function ContestantSpotlightPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const [{ data: appRow }, { data: authData }] = await Promise.all([
    supabase
      .from("box_applications")
      .select(
        "*, applicant:profiles!box_applications_user_id_fkey(username, display_name, avatar_url, city, country)"
      )
      .eq("id", id)
      .maybeSingle(),
    supabase.auth.getUser(),
  ]);

  if (!appRow) notFound();

  const { data: eventRow } = await supabase
    .from("box_events")
    .select("*, category:box_categories(*)")
    .eq("id", appRow.event_id)
    .maybeSingle();

  if (!eventRow) notFound();

  let currentUser: Profile | null = null;
  let hasVotedInEvent = false;
  let votedForThisCandidate = false;
  let canFeatureOnHost = false;

  if (authData.user) {
    const [{ data: me }, { data: myVote }, { data: mySponsors }] = await Promise.all([
      supabase
        .from("profiles")
        .select("*")
        .eq("id", authData.user.id)
        .maybeSingle(),
      supabase
        .from("box_votes")
        .select("application_id")
        .eq("event_id", eventRow.id)
        .eq("voter_id", authData.user.id)
        .maybeSingle(),
      supabase.rpc("trc_my_sponsor_companies"),
    ]);
    currentUser = (me as Profile | null) ?? null;
    if (myVote) {
      hasVotedInEvent = true;
      votedForThisCandidate = myVote.application_id === appRow.id;
    }

    const hostType = (eventRow as BoxEvent).host_page_type || "main";
    const hostId = (eventRow as BoxEvent).host_page_id;
    if (isClanStaff(currentUser?.role)) {
      canFeatureOnHost = true;
    } else if (hostType === "sponsor" && hostId && Array.isArray(mySponsors)) {
      canFeatureOnHost = mySponsors.some(
        (s: { id?: string }) => s.id === hostId
      );
    } else if (
      hostType === "gifter" &&
      hostId &&
      currentUser?.id === hostId &&
      currentUser?.role === "gifter"
    ) {
      canFeatureOnHost = true;
    }
  }

  // Only published contestant profiles are public (staff can preview before publishing)
  if (
    !appRow.is_published &&
    !isClanStaff(currentUser?.role) &&
    currentUser?.id !== appRow.user_id
  ) {
    notFound();
  }

  const synced = await fetchPublicTikTokProfile(appRow.tiktok_handle);

  return (
    
    <PageFrame>
    <ContestantSpotlightClient
      currentUser={currentUser}
      application={appRow as BoxApplication}
      event={eventRow as BoxEvent}
      hasVotedInEvent={hasVotedInEvent}
      votedForThisCandidate={votedForThisCandidate}
      canFeatureOnHost={canFeatureOnHost}
      syncedTikTok={
        synced
          ? { followers: synced.followerCount, likes: synced.heartCount }
          : null
      }
    />
    </PageFrame>
  );
}
