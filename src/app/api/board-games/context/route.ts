import { NextResponse } from "next/server";
import { withBoard } from "@/lib/board-games/http";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return withBoard(request, { optional: true }, async (rt, user) => {
    return NextResponse.json({ ok: true, ...(await rt.games.viewerContext(user.userId)) });
  });
}
