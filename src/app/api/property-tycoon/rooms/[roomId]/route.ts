import { NextResponse } from "next/server";
import { resolveNextRequestArenaAuth } from "@/lib/arena/http-handlers";
import { readLimited, respond, withService } from "@/lib/property-tycoon/http";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ roomId: string }> }) {
  const limited = readLimited(request);
  if (limited) return limited;
  const { roomId } = await context.params;
  const auth = await resolveNextRequestArenaAuth();
  return withService(async (svc) => {
    const res = await svc.getRoomView(auth.userId, roomId);
    return res.ok ? NextResponse.json(res) : respond(res);
  });
}