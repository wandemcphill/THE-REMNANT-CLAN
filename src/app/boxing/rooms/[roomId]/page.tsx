import { notFound } from "next/navigation";
import { PageFrame } from "@/components/layout/PageChrome";
import { BoxingRoomSpectatorClient } from "@/components/boxing/BoxingRoomSpectatorClient";
import { getBoxingEcosystemService } from "@/lib/boxing/ecosystem-service";
import { getBoxingService } from "@/lib/boxing/runtime";
import { getServerAuthUser } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function BoxingRoomDetailPage({
  params,
}: {
  params: Promise<{ roomId: string }>;
}) {
  const { roomId } = await params;
  const user = await getServerAuthUser();

  let room;
  try {
    room = await getBoxingEcosystemService().getRoomForViewer(roomId, user?.id ?? null);
  } catch {
    notFound();
  }

  const myFighters = user ? await getBoxingService().listFighters(user.id) : [];

  return (
    <PageFrame width="wide">
      <BoxingRoomSpectatorClient
        initialRoom={room}
        myFighters={myFighters}
        isAuthenticated={Boolean(user)}
      />
    </PageFrame>
  );
}
