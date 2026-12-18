import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { GameLeaderboardsClient } from "@/components/leaderboards/GameLeaderboardsClient";

export default async function LeaderboardsPage({
  searchParams,
}: {
  searchParams: Promise<{ game?: string }>;
}) {
  const { game } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let viewerLevel: number | null = null;
  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("player_level")
      .eq("id", user.id)
      .maybeSingle();
    viewerLevel = Number(profile?.player_level ?? 0);
  }

  return (
    <PageFrame>
      <PageHeader
        eyebrow="Competitive Standings"
        title="Game Leaderboards & Rankings"
        description="Separate verified weekly, seasonal, and all-time leaderboards for Chase, Quiz Arena, Box Games, and every TRC arena competition."
      />
      <div className="mb-4 flex flex-wrap gap-2 text-sm">
        <Link href="/games/scrabble/leaderboard" className="rounded-full border border-[var(--trc-border)] px-3 py-1 font-bold hover:border-[var(--trc-gold)]/50">
          Scrabble leaderboard
        </Link>
        <Link href="/games/checkers/leaderboard" className="rounded-full border border-[var(--trc-border)] px-3 py-1 font-bold hover:border-[var(--trc-gold)]/50">
          Checkers leaderboard
        </Link>
      </div>
      <GameLeaderboardsClient
        viewerLevel={viewerLevel}
        initialGame={game || "chase"}
      />
    </PageFrame>
  );
}
