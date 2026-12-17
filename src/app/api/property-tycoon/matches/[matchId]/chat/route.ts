import { NextResponse } from "next/server";
import { resolveNextRequestArenaAuth } from "@/lib/arena/http-handlers";
import { getRuntimeChatService, readJson, readLimited, requireUser, str, unavailable } from "@/lib/property-tycoon/http";

export const runtime = "nodejs";

/**
 * Role-split chat. The channel is derived from the authoritative seat list on the server:
 * seated players read/write `players`, everyone else reads/writes `spectators`. A client-supplied
 * channel that does not match is refused (403), never remapped. Gifts/reactions use the existing
 * gift flow and never pass through this route or the engine.
 */
export async function GET(request: Request, context: { params: Promise<{ matchId: string }> }) {
  const limited = readLimited(request);
  if (limited) return limited;
  const { matchId } = await context.params;
  const url = new URL(request.url);
  const since = Number(url.searchParams.get("since") ?? "0");
  const auth = await resolveNextRequestArenaAuth();
  let chat;
  try {
    chat = getRuntimeChatService();
  } catch (err) {
    return unavailable(err);
  }
  const result = await chat.read(auth.userId, matchId, {
    channel: url.searchParams.get("channel") ?? undefined,
    sinceMs: Number.isFinite(since) ? since : 0,
  });
  if (!result.ok) return NextResponse.json({ ok: false, code: result.code, error: result.message }, { status: result.status });
  return NextResponse.json(result);
}

export async function POST(request: Request, context: { params: Promise<{ matchId: string }> }) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const { matchId } = await context.params;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  let chat;
  try {
    chat = getRuntimeChatService();
  } catch (err) {
    return unavailable(err);
  }
  const result = await chat.post(user.userId, matchId, { channel: body.channel, body: str(body.body), stickerId: body.stickerId });
  if (!result.ok) return NextResponse.json({ ok: false, code: result.code, error: result.message }, { status: result.status });
  return NextResponse.json(result);
}

