import type { Profile } from "@/types/database";

export function splitTodayAndUpcomingBirthdays(profiles: Profile[]) {
  const now = new Date();
  const todayMonth = now.getMonth() + 1;
  const todayDay = now.getDate();

  const withBirthdays = profiles.filter(
    (p) => p.birth_day !== null && p.birth_month !== null
  );

  const todaysCelebrants = withBirthdays.filter(
    (p) => p.birth_month === todayMonth && p.birth_day === todayDay
  );

  const upcomingCelebrants = withBirthdays
    .filter((p) => !(p.birth_month === todayMonth && p.birth_day === todayDay))
    .sort((a, b) => {
      const scoreA =
        ((a.birth_month! - todayMonth + 12) % 12) * 32 +
        (a.birth_month === todayMonth && a.birth_day! < todayDay
          ? a.birth_day! + 384
          : a.birth_day!);
      const scoreB =
        ((b.birth_month! - todayMonth + 12) % 12) * 32 +
        (b.birth_month === todayMonth && b.birth_day! < todayDay
          ? b.birth_day! + 384
          : b.birth_day!);
      return scoreA - scoreB;
    });

  return { todaysCelebrants, upcomingCelebrants };
}
