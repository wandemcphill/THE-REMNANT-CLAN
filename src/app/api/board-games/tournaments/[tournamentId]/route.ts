import { NextResponse } from "next/server";
import { readJson, str, withBoard } from "@/lib/board-games/http";

export const runtime = "nodejs";

type Context = { params: Promise<{ tournamentId: string }> };

function resultResponse(result: { ok: boolean; status?: number; code?: string; message?: string; [key: string]: unknown }) {
  return result.ok
    ? NextResponse.json(result)
    : NextResponse.json({ ok: false, code: result.code, error: result.message }, { status: result.status ?? 400 });
}

export async function GET(request: Request, context: Context) {
  const { tournamentId } = await context.params;
  return withBoard(request, { optional: true }, async (rt, user) => {
    if (!rt.tournaments) return NextResponse.json({ ok: false, error: "Tournaments are unavailable." }, { status: 503 });
    const code = new URL(request.url).searchParams.get("code");
    return resultResponse(await rt.tournaments.view(user.userId, tournamentId, code));
  });
}

export async function POST(request: Request, context: Context) {
  const { tournamentId } = await context.params;
  return withBoard(request, { write: true }, async (rt, user) => {
    if (!rt.tournaments) return NextResponse.json({ ok: false, error: "Tournaments are unavailable." }, { status: 503 });
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const action = str(body.action);
    const code = str(body.accessCode);
    if (action === "register") return resultResponse(await rt.tournaments.register(user.userId, tournamentId, code));
    if (action === "leave") return resultResponse(await rt.tournaments.leave(user.userId, tournamentId));
    if (action === "start") return resultResponse(await rt.tournaments.start(user.userId, tournamentId));
    if (action === "cancel") return resultResponse(await rt.tournaments.cancel(user.userId, tournamentId));
    return NextResponse.json({ ok: false, error: "Unknown tournament action." }, { status: 400 });
  });
}
