import { NextResponse } from "next/server";
import { readJson, readLimited, requireUser, respond, withService } from "@/lib/property-tycoon/http";
import type { CreateRoomInput } from "@/lib/property-tycoon/service";

export const runtime = "nodejs";

/** Public lobby list (no join codes for non-members are exposed beyond public rooms). */
export async function GET(request: Request) {
  const limited = readLimited(request);
  if (limited) return limited;
  return withService(async (svc) => NextResponse.json({ ok: true, rooms: await svc.listPublicRooms() }));
}

export async function POST(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  return withService(async (svc) => respond(await svc.createRoom(user.userId, body as CreateRoomInput)));
}