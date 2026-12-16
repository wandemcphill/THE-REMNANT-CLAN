import { readJson, withMember } from "@/lib/penalty-clash/runtime";

export const runtime = "nodejs";

import { PcError } from "@/lib/penalty-clash/types";

export async function POST(request: Request, ctx: { params: Promise<{ roomId: string; action: string }> }) {
  const { roomId, action } = await ctx.params;
  return withMember(request, async ({ userId, svc }) => {
    const body = (await readJson(request)) as Record<string, unknown>;
    switch (action) {
      case "invite":
        return svc.inviteToRoom(userId, roomId, body.username);
      case "ready":
        return { room: await svc.setReady(userId, roomId, body.ready !== false) };
      case "start":
        return svc.startRoom(userId, roomId);
      case "cancel":
        return { room: await svc.cancelRoom(userId, roomId) };
      default:
        throw new PcError("not_found", "Unknown room action.", 404);
    }
  });
}