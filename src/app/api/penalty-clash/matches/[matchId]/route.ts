import { readJson, withMember } from "@/lib/penalty-clash/runtime";

export const runtime = "nodejs";

import { PcError } from "@/lib/penalty-clash/types";

/**
 * Participant-only match metadata. When the match is completed this also (idempotently) finalises it, so a
 * missed Arena completion hook can never leave statistics, fixtures or trophies unwritten.
 */
export async function GET(request: Request, ctx: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await ctx.params;
  return withMember(request, async ({ userId, auth, svc }) => {
    const access = await svc.matchAccess(matchId, userId);
    if (!access) throw new PcError("not_found", "Match not found.", 404);
    if (!access.participant && !auth.isStaff && access.mode !== "tournament") throw new PcError("forbidden", "This match is private.", 403);
    let finalised = false;
    if (access.status === "completed") {
      await svc.ensureFinalized(matchId);
      finalised = true;
    }
    const s = access.state;
    return {
      matchId,
      mode: access.mode,
      status: access.status,
      participant: access.participant,
      finalised,
      links: s.links,
      drill: s.drill,
    };
  });
}