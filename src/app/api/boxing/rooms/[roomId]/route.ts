import { NextRequest, NextResponse } from "next/server";
import { resolveNextRequestArenaAuth } from "@/lib/arena/http-handlers";
import { parseAuthoritativeInputCommand } from "@/lib/boxing/combat-authority";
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
    const command = parseAuthoritativeInputCommand(body.command);
    if (!command) {
      return NextResponse.json({ ok: false, error: "Invalid combat command payload.", code: "VALIDATION_ERROR" }, { status: 400 });
    }
    const room = await getBoxingEcosystemService().submitRoomCombatInput({
      userId,
      roomId,
      command,
    });
    return NextResponse.json({ ok: true, room });
  });
}
