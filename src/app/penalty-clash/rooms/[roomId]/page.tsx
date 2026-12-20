import type { Metadata } from "next";
import { PageFrame } from "@/components/layout/PageChrome";
import { RoomLobby } from "@/components/penalty-clash/RoomLobby";
import { PublicGamePreviewPage } from "@/components/games/PublicGamePreviewPage";
import { getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Penalty Clash - Room | TRC Arena" };

export default async function PenaltyClashRoomPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  const id = decodeURIComponent(roomId);
  const user = await getServerAuthUser();
  if (!user) {
    return (
      <PublicGamePreviewPage
        game="penalty-clash"
        returnPath={`/penalty-clash/rooms/${id}`}
        subrouteLabel={`Room ${id.slice(0, 8)}`}
      />
    );
  }
  return (
    <PageFrame width="wide">
      <RoomLobby roomId={id} />
    </PageFrame>
  );
}
