import type { Metadata } from "next";
import { PageFrame } from "@/components/layout/PageChrome";
import { PenaltyClashMatchRoom } from "@/components/penalty-clash/PenaltyClashMatchRoom";
import { PublicGamePreviewPage } from "@/components/games/PublicGamePreviewPage";
import { getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Penalty Clash - Match | TRC Arena" };

export default async function PenaltyClashMatchPage({ params }: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await params;
  const id = decodeURIComponent(matchId);
  const user = await getServerAuthUser();
  if (!user) {
    return (
      <PublicGamePreviewPage
        game="penalty-clash"
        returnPath={`/penalty-clash/matches/${id}`}
        subrouteLabel={`Match #${id.slice(0, 8)}`}
      />
    );
  }
  return (
    <PageFrame width="wide">
      <PenaltyClashMatchRoom matchId={id} viewerUserId={user.id} />
    </PageFrame>
  );
}
