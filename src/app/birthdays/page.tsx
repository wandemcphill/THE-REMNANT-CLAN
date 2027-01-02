import { pageMetadata } from "@/lib/seo";
import { createClient } from "@/lib/supabase/server";
import { BirthdayCelebrationSection } from "@/components/birthdays/BirthdayCelebrationSection";
import { BirthdaySpotlightLane } from "@/components/birthdays/BirthdaySpotlightLane";
import {
  splitTodayAndUpcomingBirthdays,
  type BirthdayCelebrationPost,
} from "@/lib/birthdays";
import type { BirthdayWish, Profile } from "@/types/database";
import { DirectoryHubNav } from "@/components/clan/ClanHubNavs";
import { PageFrame } from "@/components/layout/PageChrome";

export const metadata = pageMetadata("/birthdays");

export default async function BirthdaysPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  // Birthdays are shown only to signed-in members and only when the member opts in.
  const [{ data: birthdayProfiles, error: birthdayError }, { data: wishes }, { data: posts }] =
    await Promise.all([
      user
        ? supabase.rpc("trc_list_birthday_profiles")
        : Promise.resolve({ data: [] as unknown[], error: null }),
      supabase
        .from("birthday_wishes")
        .select(
          "*, sender:profiles!birthday_wishes_sender_id_fkey(username, display_name, avatar_url, role), celebrant:profiles!birthday_wishes_celebrant_id_fkey(username, display_name, tiktok_handle)"
        )
        .order("created_at", { ascending: false })
        .limit(30),
      user
        ? supabase
            .from("trc_birthday_posts")
            .select(
              "*, celebrant:profiles!trc_birthday_posts_celebrant_user_id_fkey(id, username, display_name, avatar_url, tiktok_handle), author:profiles!trc_birthday_posts_created_by_user_id_fkey(id, username, display_name, role)"
            )
            .order("celebration_date", { ascending: false })
            .order("created_at", { ascending: false })
            .limit(30)
        : Promise.resolve({ data: [] as unknown[] }),
    ]);

  if (birthdayError) {
    throw new Error("The opt-in birthday list is temporarily unavailable");
  }

  let currentUser: Profile | null = null;
  if (user) {
    const { data: me, error: meError } = await supabase.rpc("trc_get_my_profile");
    if (meError) {
      throw new Error("Unable to load your profile");
    }
    currentUser = (me as unknown as Profile | null) ?? null;
  }

  const allCelebrants = (birthdayProfiles || []) as unknown as Profile[];
  const { todaysCelebrants, upcomingCelebrants } =
    splitTodayAndUpcomingBirthdays(allCelebrants);

  return (
    <PageFrame>
      <DirectoryHubNav activeTab="birthdays" />
      <div className="space-y-6">
        <BirthdayCelebrationSection
          currentUser={currentUser}
          todaysCelebrants={todaysCelebrants}
          upcomingCelebrants={upcomingCelebrants}
          initialWishes={(wishes || []) as BirthdayWish[]}
          compact={false}
        />
        <BirthdaySpotlightLane
          currentUser={currentUser}
          celebrants={allCelebrants}
          initialPosts={(posts || []) as BirthdayCelebrationPost[]}
        />
      </div>
    </PageFrame>
  );
}
