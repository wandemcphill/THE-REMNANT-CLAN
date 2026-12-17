import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageFrame } from "@/components/layout/PageChrome";
import { PenaltyClashMatchRoom } from "@/components/penalty-clash/PenaltyClashMatchRoom";
import { getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Penalty Clash - Match | TRC Arena" };

export default async function PenaltyClashMatchPage({ params }: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await params;
  const id = decodeURIComponent(matchId);
  const user = await getServerAuthUser();
  if (!user) redirect(`/auth?mode=login&next=${encodeURIComponent(`/penalty-clash/matches/${id}`)}`);
  return (
    <PageFrame width="wide">
      <PenaltyClashMatchRoom matchId={id} viewerUserId={user.id} />
    </PageFrame>
  );
}
