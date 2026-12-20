import type { Metadata } from "next";
import Link from "next/link";
import { PageFrame } from "@/components/layout/PageChrome";
import LudoGameStage from "@/components/ludo/LudoGameStage";
import { ludoEnabled } from "@/lib/ludo/http";
import { viewerDisplayName, viewerProfilePhotoUrl } from "@/lib/ludo/viewer";
import { getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ludo 3D - Match | TRC",
};

export default async function LudoMatchPage({ params }: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await params;
  const user = await getServerAuthUser();

  if (!ludoEnabled()) {
    return (
      <PageFrame width="wide">
        <section className="trc-sheet space-y-2 rounded-2xl p-5">
          <h1 className="text-lg font-bold">Ludo 3D is not available</h1>
          <p className="text-sm text-[var(--trc-ink-muted)]">The game is switched off on this server.</p>
          <Link href="/ludo" className="trc-gold-btn inline-flex min-h-10 items-center rounded-xl px-4 text-xs font-bold">
            Back
          </Link>
        </section>
      </PageFrame>
    );
  }
  if (!user) {
    return (
      <PageFrame width="wide">
        <section className="trc-sheet space-y-2 rounded-2xl p-5">
          <h1 className="text-lg font-bold">Sign in to join this match</h1>
          <Link href={`/auth?mode=login&next=${encodeURIComponent(`/ludo/${decodeURIComponent(matchId)}`)}`} className="trc-gold-btn inline-flex min-h-10 items-center rounded-xl px-4 text-xs font-bold">
            Sign in
          </Link>
        </section>
      </PageFrame>
    );
  }

  return (
    <PageFrame width="wide">
      <LudoGameStage mode={{ kind: "online", matchId: decodeURIComponent(matchId) }} viewerName={viewerDisplayName(user)} viewerPhotoUrl={await viewerProfilePhotoUrl(user)} />
    </PageFrame>
  );
}
