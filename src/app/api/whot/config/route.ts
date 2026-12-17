import { NextResponse } from "next/server";
import { BUILTIN_RULESETS } from "@/lib/games/whot/rulesets/presets";
import { getWhotRuntime, readLimited, realValueActive, unavailable, whotEnabled } from "@/lib/whot/http";
import { loadSettings } from "@/lib/whot/settings";

export const runtime = "nodejs";

/** Non-secret flags and public settings, so the client hides or disables what the server would refuse anyway. */
export async function GET(request: Request) {
  const limited = readLimited(request);
  if (limited) return limited;
  if (!whotEnabled()) return NextResponse.json({ ok: true, enabled: false, realValueEnabled: false });
  try {
    const rt = getWhotRuntime();
    const s = await loadSettings(rt.store);
    const paid = realValueActive() && s.paidEnabled;
    return NextResponse.json({
      ok: true,
      enabled: s.enabled,
      persistent: rt.persistent,
      // Stakes are only advertised when they can actually be charged.
      realValueEnabled: paid,
      commissionPercent: 10,
      stakeTiers: paid ? s.stakeTiers : [],
      minStakeTrc: paid ? s.minStakeTrc : 0,
      maxStakeTrc: paid ? s.maxStakeTrc : 0,
      turnTimerSeconds: s.turnTimerSeconds,
      reconnectGraceSeconds: s.reconnectGraceSeconds,
      rulesets: BUILTIN_RULESETS.map((r) => ({
        id: r.id,
        version: r.version,
        name: r.name,
        minPlayers: r.minPlayers,
        maxPlayers: r.maxPlayers,
        approvedForPaidCompetitive: r.approvedForPaidCompetitive,
      })),
    });
  } catch (err) {
    return unavailable(err);
  }
}
