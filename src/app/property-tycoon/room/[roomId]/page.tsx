import type { Metadata } from "next";
import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { RoomLobbyClient } from "@/components/property-tycoon/RoomLobbyClient";
import { propertyTycoonEnabled } from "@/lib/property-tycoon/http";
import { getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Lagos Property Tycoon - Room | TRC",
};

export default async function PropertyTycoonRoomPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  const user = await getServerAuthUser();
  return (
    <PageFrame width="desk">
      <PageHeader eyebrow="Lagos Property Tycoon" title="Room lobby" />
      {propertyTycoonEnabled() ? (
        <RoomLobbyClient roomId={decodeURIComponent(roomId)} viewerId={user?.id ?? null} />
      ) : (
        <p className="text-sm text-[var(--trc-ink-muted)]">Property Tycoon is not enabled on this server.</p>
      )}
    </PageFrame>
  );
}
