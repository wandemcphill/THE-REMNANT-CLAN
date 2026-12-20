import type { Metadata } from "next";
import Link from "next/link";
import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { LudoRoomClient } from "@/components/ludo/LudoRoomClient";
import { ludoEnabled } from "@/lib/ludo/http";
import { getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ludo 3D - Room | TRC",
};

export default async function LudoRoomPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  const user = await getServerAuthUser();
  return (
    <PageFrame width="desk">
      <PageHeader eyebrow="Ludo 3D" title="Room lobby" />
      {!ludoEnabled() ? (
        <p className="text-sm text-[var(--trc-ink-muted)]">Ludo 3D is not enabled on this server.</p>
      ) : !user ? (
        <Link href={`/auth?mode=login&next=${encodeURIComponent(`/ludo/room/${decodeURIComponent(roomId)}`)}`} className="trc-gold-btn inline-flex min-h-10 items-center rounded-xl px-4 text-xs font-bold">
          Sign in to join this room
        </Link>
      ) : (
        <LudoRoomClient roomId={decodeURIComponent(roomId)} viewerId={user.id} />
      )}
    </PageFrame>
  );
}
