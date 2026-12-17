import { NextResponse } from "next/server";
import { readJson, respond, withWhot } from "@/lib/whot/http";
import { parseRoomFilters, parseRoomInput } from "@/lib/whot/route-input";

export const runtime = "nodejs";

/** Public room discovery with filters. Private rooms are never listed. */
export async function GET(request: Request) {
  return withWhot(request, {}, async (rt, user) => {
    const rooms = await rt.rooms.list(parseRoomFilters(new URL(request.url).searchParams), user.userId);
    return NextResponse.json({ ok: true, rooms });
  });
}

export async function POST(request: Request) {
  return withWhot(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    return respond(await rt.rooms.createRoom(user.userId, parseRoomInput(body)));
  });
}
