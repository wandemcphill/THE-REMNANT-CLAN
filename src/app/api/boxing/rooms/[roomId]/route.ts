import { NextRequest, NextResponse } from "next/server";
import { resolveNextRequestArenaAuth } from "@/lib/arena/http-handlers";
import type { AuthoritativeInputCommand } from "@/lib/boxing/combat-authority";
import { getBoxingEcosystemService } from "@/lib/boxing/ecosystem-service";
import { handleBoxingError, readJsonBody, withAuthenticatedMember } from "@/lib/boxing/runtime";
import { sanitizeText } from "@/lib/boxing/validation";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ roomId: string }> },
) {
  try {
    const { roomId } = await context.params;
    const auth = await resolveNextRequestArenaAuth();
    const room = await getBoxingEcosystemService().getRoomForViewer(roomId, auth.userId);
    return NextResponse.json({ ok: true, room });
  } catch (err) {
    return handleBoxingError(err);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ roomId: string }> },
) {
  const { roomId } = await context.params;
  return withAuthenticatedMember(request, async ({ userId }) => {
    const body = await readJsonBody(request);
    const fighterId = sanitizeText(body.fighterId, 64);
    if (!fighterId) {
      return NextResponse.json({ ok: false, error: "fighterId required.", code: "VALIDATION_ERROR" }, { status: 400 });
    }
    const room = await getBoxingEcosystemService().joinRoom({ userId, roomId, fighterId });
    return NextResponse.json({ ok: true, room });
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ roomId: string }> },
) {
  const { roomId } = await context.params;
  return withAuthenticatedMember(request, async ({ userId }) => {
    const body = await readJsonBody(request);
    const command = body.command as AuthoritativeInputCommand | undefined;
    if (!command || typeof command.type !== "string") {
      return NextResponse.json({ ok: false, error: "Valid combat command required.", code: "VALIDATION_ERROR" }, { status: 400 });
    }
    const room = await getBoxingEcosystemService().submitRoomCombatInput({
      userId,
      roomId,
      command,
    });
    return NextResponse.json({ ok: true, room });
  });
}
