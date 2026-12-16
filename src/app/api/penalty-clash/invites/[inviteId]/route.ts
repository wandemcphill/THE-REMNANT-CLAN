import { readJson, withMember } from "@/lib/penalty-clash/runtime";

export const runtime = "nodejs";

import { PcError } from "@/lib/penalty-clash/types";

export async function POST(request: Request, ctx: { params: Promise<{ inviteId: string }> }) {
  const { inviteId } = await ctx.params;
  return withMember(request, async ({ userId, svc }) => {
    const body = (await readJson(request)) as { action?: unknown };
    if (body.action === "accept") return svc.respondToInvite(userId, inviteId, true);
    if (body.action === "decline") return svc.respondToInvite(userId, inviteId, false);
    if (body.action === "revoke") {
      await svc.revokeInvite(userId, inviteId);
      return { ok: true };
    }
    throw new PcError("invalid_request", "action must be accept, decline or revoke.", 400);
  });
}