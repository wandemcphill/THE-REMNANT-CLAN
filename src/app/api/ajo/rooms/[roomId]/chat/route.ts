import { requireAuthenticatedAjoActor } from "@/lib/ajo/adapters/trc-auth";
import { AjoDomainError } from "@/lib/ajo/errors";
import { getAjoService } from "@/lib/ajo/runtime";
import { jsonOk, readJsonBody, toAjoErrorResponse } from "../../../_utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: Request,
  context: { params: Promise<{ roomId: string }> }
) {
  try {
    const actor = await requireAuthenticatedAjoActor();
    const { roomId } = await context.params;
    const url = new URL(request.url);
    const cycleNumber = Number(url.searchParams.get("cycle") || "1");

    const messages = await getAjoService().getRoomChatMessages({
      roomId,
      cycleNumber: Number.isFinite(cycleNumber) && cycleNumber >= 1 ? cycleNumber : 1,
      requesterUserId: actor.userId,
    });

    return jsonOk({ messages });
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ roomId: string }> }
) {
  try {
    const actor = await requireAuthenticatedAjoActor();
    const { roomId } = await context.params;
    const body = await readJsonBody(request);
    const cycleNumber = Number(body.cycleNumber || 1);
    const messageBody = typeof body.body === "string" ? body.body : "";

    if (!Number.isFinite(cycleNumber) || cycleNumber < 1) {
      throw new AjoDomainError("INVALID_CYCLE", "Valid cycleNumber required.", 400);
    }

    const message = await getAjoService().sendRoomChatMessage({
      roomId,
      cycleNumber,
      senderUserId: actor.userId,
      senderDisplayName: actor.displayName,
      body: messageBody,
    });

    return jsonOk({ message }, 201);
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ roomId: string }> }
) {
  try {
    const actor = await requireAuthenticatedAjoActor();
    const { roomId } = await context.params;
    const body = await readJsonBody(request);
    const messageId = typeof body.messageId === "string" ? body.messageId : "";
    const emoji = typeof body.emoji === "string" ? body.emoji : "";
    const cycleNumber = Number(body.cycleNumber || 1);

    if (!messageId || !emoji) {
      throw new AjoDomainError("INVALID_REACTION", "messageId and emoji required.", 400);
    }

    const message = await getAjoService().toggleChatReaction({
      roomId,
      cycleNumber,
      messageId,
      userId: actor.userId,
      emoji,
    });

    return jsonOk({ message });
  } catch (err) {
    return toAjoErrorResponse(err);
  }
}
