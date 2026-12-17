import { NextResponse } from "next/server";
import { readJson, respond, str, withWhot } from "@/lib/whot/http";
import { EMOJI_IDS, STICKER_IDS } from "@/lib/whot/social-service";

export const runtime = "nodejs";

/** GET: this viewer's channel (players see `player`, everyone else `spectator`). ?since=<ms>. */
export async function GET(request: Request, context: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await context.params;
  return withWhot(request, {}, async (rt, user) => {
    const q = new URL(request.url).searchParams;
    const since = Number(q.get("since") ?? 0);
    const result = await rt.social.list(user.userId, matchId, { since: Number.isFinite(since) ? since : 0, code: q.get("code") ?? undefined });
    if (!result.ok) return respond(result);
    return NextResponse.json({ ...result, emoji: EMOJI_IDS, stickers: STICKER_IDS });
  });
}

/** POST { kind: "chat"|"emoji"|"sticker", body, targetUserId?, clientEventId? } or { report: "reason" }. */
export async function POST(request: Request, context: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await context.params;
  return withWhot(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    if (typeof body.report === "string") return respond(await rt.social.report(user.userId, matchId, body.report));
    return respond(
      await rt.social.post(user.userId, matchId, {
        kind: body.kind,
        body: body.body,
        targetUserId: body.targetUserId,
        clientEventId: body.clientEventId,
        code: str(body.code),
      })
    );
  });
}
