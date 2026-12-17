import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageFrame } from "@/components/layout/PageChrome";
import { TournamentView } from "@/components/penalty-clash/TournamentView";
import { getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Penalty Clash - Tournament | TRC Arena" };

export default async function PenaltyClashTournamentPage({ params }: { params: Promise<{ tournamentId: string }> }) {
  const { tournamentId } = await params;
  const id = decodeURIComponent(tournamentId);
  const user = await getServerAuthUser();
  if (!user) redirect(`/auth?mode=login&next=${encodeURIComponent(`/penalty-clash/tournaments/${id}`)}`);
  return (
    <PageFrame width="wide">
      <TournamentView tournamentId={id} viewerUserId={user.id} />
    </PageFrame>
  );
}
