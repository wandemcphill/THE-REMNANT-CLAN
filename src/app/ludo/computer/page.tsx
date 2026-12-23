import type { Metadata } from "next";
import { PageFrame } from "@/components/layout/PageChrome";
import LudoGameStage from "@/components/ludo/LudoGameStage";
import type { Difficulty, RulesetId } from "@/lib/games/ludo/types";
import { viewerDisplayName, viewerProfilePhotoUrl, viewerUsername } from "@/lib/ludo/viewer";
import { getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ludo 3D - Play Computer | TRC",
};

export default async function LudoComputerPage({ searchParams }: { searchParams: Promise<{ ruleset?: string; players?: string; difficulty?: string }> }) {
  const q = await searchParams;
  const ruleset: RulesetId = q.ruleset === "classic" ? "classic" : "naija";
  const players = (["2", "3", "4"].includes(q.players ?? "") ? Number(q.players) : 2) as 2 | 3 | 4;
  const difficulty: Difficulty = q.difficulty === "easy" || q.difficulty === "hard" ? q.difficulty : "normal";
  const user = await getServerAuthUser();
  const username = await viewerUsername(user);
  const viewerName = username ? `@${username}` : viewerDisplayName(user);
  return (
    <PageFrame width="wide">
      <LudoGameStage mode={{ kind: "offline", rulesetId: ruleset, playerCount: players, difficulty }} viewerName={viewerName} viewerPhotoUrl={await viewerProfilePhotoUrl(user)} backLabel="Back to Ludo" />
    </PageFrame>
  );
}
