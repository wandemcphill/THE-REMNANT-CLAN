import { NextRequest, NextResponse } from "next/server";
import { resolveNextRequestArenaAuth } from "@/lib/arena/http-handlers";
import { getBoxingEcosystemService } from "@/lib/boxing/ecosystem-service";
import type { BoxingRoomMode, BoxingRoomStatus } from "@/lib/boxing/ecosystem-types";
import { handleBoxingError, readJsonBody, withAuthenticatedMember } from "@/lib/boxing/runtime";
import { sanitizeText } from "@/lib/boxing/validation";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const auth = await resolveNextRequestArenaAuth();
    const { searchParams } = new URL(request.url);
    const status = (searchParams.get("status") as BoxingRoomStatus | null) || undefined;
    const roomMode = (searchParams.get("roomMode") as BoxingRoomMode | null) || undefined;

    const rooms = await getBoxingEcosystemService().listRooms({
      userId: auth.userId,
      status,
      roomMode,
    });
    return NextResponse.json({ ok: true, rooms });
  } catch (err) {
    return handleBoxingError(err);
  }
}

export async function POST(request: NextRequest) {
  return withAuthenticatedMember(request, async ({ userId }) => {
    const body = await readJsonBody(request);
    const fighterId = sanitizeText(body.fighterId, 64);
    if (!fighterId) {
      return NextResponse.json({ ok: false, error: "fighterId required.", code: "VALIDATION_ERROR" }, { status: 400 });
    }
    const room = await getBoxingEcosystemService().createRoom({
      userId,
      fighterId,
      roomMode: body.roomMode === "practice" ? "practice" : "professional",
      visibility: body.visibility === "private" ? "private" : "public",
      roundsScheduled: Number(body.roundsScheduled ?? 3),
    });
    return NextResponse.json({ ok: true, room }, { status: 201 });
  });
}
