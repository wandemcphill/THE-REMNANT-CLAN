import type { Metadata } from "next";
import { PageFrame } from "@/components/layout/PageChrome";
import { TournamentView } from "@/components/penalty-clash/TournamentView";
import { PublicGamePreviewPage } from "@/components/games/PublicGamePreviewPage";
import { getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Penalty Clash - Tournament | TRC Arena" };

export default async function PenaltyClashTournamentPage({ params }: { params: Promise<{ tournamentId: string }> }) {
  const { tournamentId } = await params;
  const id = decodeURIComponent(tournamentId);
  const user = await getServerAuthUser();
  if (!user) {
    return (
      <PublicGamePreviewPage
        game="penalty-clash"
        returnPath={`/penalty-clash/tournaments/${id}`}
        subrouteLabel={`Tournament ${id.slice(0, 8)}`}
      />
    );
  }
  return (
    <PageFrame width="wide">
      <TournamentView tournamentId={id} viewerUserId={user.id} />
    </PageFrame>
  );
}
