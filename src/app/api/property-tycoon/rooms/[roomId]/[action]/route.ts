import { NextResponse } from "next/server";
import { readJson, requireUser, respond, withService } from "@/lib/property-tycoon/http";

export const runtime = "nodejs";

const ACTIONS = new Set(["join", "ready", "leave", "start", "cancel"]);

export async function POST(request: Request, context: { params: Promise<{ roomId: string; action: string }> }) {
  const { roomId, action } = await context.params;
  if (!ACTIONS.has(action)) return NextResponse.json({ ok: false, error: "Unknown room action" }, { status: 404 });
  const user = await requireUser();
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  return withService(async (svc) => {
    switch (action) {
      case "join":
        return respond(await svc.joinRoom(user.userId, { roomId }));
      case "ready":
        return respond(await svc.setReady(user.userId, roomId, body.ready !== false));
      case "leave":
        return respond(await svc.leaveRoom(user.userId, roomId));
      case "start":
        return respond(await svc.startRoom(user.userId, roomId));
      default:
        return respond(await svc.cancelRoom(user.userId, roomId, user.isStaff));
    }
  });
}