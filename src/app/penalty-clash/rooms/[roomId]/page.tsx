import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PageFrame } from "@/components/layout/PageChrome";
import { RoomLobby } from "@/components/penalty-clash/RoomLobby";
import { getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: "Penalty Clash - Room | TRC Arena" };

export default async function PenaltyClashRoomPage({ params }: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await params;
  const id = decodeURIComponent(roomId);
  const user = await getServerAuthUser();
  if (!user) redirect(`/auth?mode=login&next=${encodeURIComponent(`/penalty-clash/rooms/${id}`)}`);
  return (
    <PageFrame width="wide">
      <RoomLobby roomId={id} />
    </PageFrame>
  );
}
