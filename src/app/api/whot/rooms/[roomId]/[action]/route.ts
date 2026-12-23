import { NextResponse } from "next/server";
import { readJson, respond, str, withWhot } from "@/lib/whot/http";

export const runtime = "nodejs";

const ACTIONS = new Set(["join", "leave", "ready", "waitlist", "leave-waitlist", "start", "cancel"]);

export async function POST(request: Request, context: { params: Promise<{ roomId: string; action: string }> }) {
  const { roomId, action } = await context.params;
  if (!ACTIONS.has(action)) return NextResponse.json({ ok: false, error: "Unknown room action" }, { status: 404 });
  return withWhot(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const ctx = { code: str(body.code), passcode: str(body.passcode), termsAccepted: body.termsAccepted === true };
    switch (action) {
      case "join":
        return respond(await rt.rooms.join(roomId, user.userId, ctx));
      case "leave":
        return respond(await rt.rooms.leave(roomId, user.userId));
      case "ready":
        return respond(await rt.rooms.setReady(roomId, user.userId, body.ready !== false));
      case "waitlist":
        return respond(await rt.rooms.joinWaitlist(roomId, user.userId, { termsAccepted: body.termsAccepted === true }));
      case "leave-waitlist":
        return respond(await rt.rooms.leaveWaitlist(roomId, user.userId));
      case "start":
        return respond(await rt.rooms.start(roomId, user.userId, { staff: user.isStaff }));
      default:
        return respond(await rt.rooms.cancel(roomId, user.userId, { staff: user.isStaff }));
    }
  });
}
