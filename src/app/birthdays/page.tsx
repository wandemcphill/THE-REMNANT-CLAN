import { pageMetadata } from "@/lib/seo";
import { createClient } from "@/lib/supabase/server";
import { BirthdayCelebrationSection } from "@/components/birthdays/BirthdayCelebrationSection";
import { splitTodayAndUpcomingBirthdays } from "@/lib/birthdays";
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
  const [{ data: birthdayProfiles, error: birthdayError }, { data: wishes }] = await Promise.all([
    user
      ? supabase.rpc("trc_list_birthday_profiles")
      : Promise.resolve({ data: [] as unknown[] , error: null }),
    supabase
      .from("birthday_wishes")
      .select(
        "*, sender:profiles!birthday_wishes_sender_id_fkey(username, display_name, avatar_url, role), celebrant:profiles!birthday_wishes_celebrant_id_fkey(username, display_name, tiktok_handle)"
      )
      .order("created_at", { ascending: false })
      .limit(30),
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

  const { todaysCelebrants, upcomingCelebrants } = splitTodayAndUpcomingBirthdays(
    (birthdayProfiles || []) as unknown as Profile[]
  );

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
    </div>
    </PageFrame>
  );
}
