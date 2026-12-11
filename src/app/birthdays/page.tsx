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

  // Birthday day and month are hidden from anon (PRD section 3), so the celebrant list is for signed-in users only.
  const [{ data: birthdayProfiles }, { data: wishes }] = await Promise.all([
    user
      ? supabase
          .from("profiles")
          .select("*")
          .not("birth_day", "is", null)
          .not("birth_month", "is", null)
      : Promise.resolve({ data: [] }),
    supabase
      .from("birthday_wishes")
      .select(
        "*, sender:profiles!birthday_wishes_sender_id_fkey(username, display_name, avatar_url, role), celebrant:profiles!birthday_wishes_celebrant_id_fkey(username, display_name, tiktok_handle)"
      )
      .order("created_at", { ascending: false })
      .limit(30),
  ]);

  let currentUser: Profile | null = null;
  if (user) {
    const { data: me } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", user.id)
      .maybeSingle();
    currentUser = (me as Profile | null) ?? null;
  }

  const { todaysCelebrants, upcomingCelebrants } = splitTodayAndUpcomingBirthdays(
    (birthdayProfiles || []) as Profile[]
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
