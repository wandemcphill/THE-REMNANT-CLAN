import type { Metadata } from "next";
import { PageFrame } from "@/components/layout/PageChrome";
import { RoomDetailClient } from "@/components/ajo/RoomDetailClient";
import { getAjoService } from "@/lib/ajo/runtime";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ roomId: string }>;
}): Promise<Metadata> {
  const { roomId } = await params;
  try {
    const detail = await getAjoService().getRoomDetails(roomId, undefined);
    return {
      title: `${detail.room.name} (${detail.room.roomCode}) | TRC Ajo`,
      description: `${detail.room.contributionAmountCoins.toLocaleString()} TRC Coin ${detail.room.frequency.toLowerCase()} circle · ${detail.occupiedSlots}/${detail.room.maxParticipants} seats.`,
    };
  } catch {
    return {
      title: "TRC Ajo Circle | The Remnant Clan",
      description: "Join or inspect a TRC Ajo / Isusu savings circle.",
    };
  }
}

export default async function AjoRoomDetailPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  return (
    <PageFrame width="wide">
      <RoomDetailClient roomId={roomId} />
    </PageFrame>
  );
}
