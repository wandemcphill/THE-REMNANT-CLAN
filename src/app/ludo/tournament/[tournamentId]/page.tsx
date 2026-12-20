import type { Metadata } from "next";
import Link from "next/link";
import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { LudoTournamentClient } from "@/components/ludo/LudoTournamentClient";
import { ludoEnabled } from "@/lib/ludo/http";
import { getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ludo 3D - Tournament | TRC",
};

export default async function LudoTournamentPage({ params }: { params: Promise<{ tournamentId: string }> }) {
  const { tournamentId } = await params;
  const user = await getServerAuthUser();
  return (
    <PageFrame width="wide">
      <PageHeader eyebrow="Ludo 3D" title="Tournament" />
      {!ludoEnabled() ? (
        <p className="text-sm text-[var(--trc-ink-muted)]">Ludo 3D is not enabled on this server.</p>
      ) : !user ? (
        <Link href={`/auth?mode=login&next=${encodeURIComponent(`/ludo/tournament/${decodeURIComponent(tournamentId)}`)}`} className="trc-gold-btn inline-flex min-h-10 items-center rounded-xl px-4 text-xs font-bold">
          Sign in to view this tournament
        </Link>
      ) : (
        <LudoTournamentClient tournamentId={decodeURIComponent(tournamentId)} />
      )}
    </PageFrame>
  );
}
