import { readJson, respond, str, withBoard } from "@/lib/board-games/http";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await context.params;
  return withBoard(request, { optional: true }, async (rt, user) => {
    const code = new URL(request.url).searchParams.get("code") ?? undefined;
    return respond(await rt.games.roomDetail(user.userId, roomId, code));
  });
}

export async function POST(request: Request, context: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await context.params;
  return withBoard(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const action = str(body.action) ?? "join";
    if (action === "cancel") return respond(await rt.games.cancelRoom(user.userId, roomId));
    if (action === "invite") {
      const target = str(body.userId) ?? str(body.handle) ?? str(body.username);
      if (!target) return respond({ ok: false, status: 400, code: "INVITE", message: "Enter a member username to invite." });
      return respond(await rt.games.invite(user.userId, roomId, target));
    }
    if (action === "respond") return respond(await rt.games.respondInvite(user.userId, roomId, body.accept !== false));
    return respond(await rt.games.joinRoom(user.userId, roomId, str(body.code), body.termsAccepted === true));
  });
}
