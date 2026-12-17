import { NextResponse } from "next/server";
import { getLudoRuntime, ludoEnabled, readLimited, realValueActive, unavailable } from "@/lib/ludo/http";
import { CLASSIC_VERSION, NAIJA_VERSION } from "@/lib/games/ludo/rulesets";

export const runtime = "nodejs";

/** Non-secret feature flags and public settings, so the hub can hide or disable what the server would refuse anyway. */
export async function GET(request: Request) {
  const limited = readLimited(request);
  if (limited) return limited;
  if (!ludoEnabled()) return NextResponse.json({ ok: true, enabled: false, realValueEnabled: false });
  try {
    const rt = getLudoRuntime();
    const s = await rt.matches.settings();
    const paid = realValueActive();
    return NextResponse.json({
      ok: true,
      enabled: s.enabled,
      realValueEnabled: paid,
      rulesets: {
        classic: { enabled: s.classicEnabled, version: CLASSIC_VERSION },
        naija: { enabled: s.naijaEnabled, version: NAIJA_VERSION },
      },
      // Fees are only advertised when they will actually be charged.
      roomFeeTrc: paid ? s.roomFeeTrc : {},
      tournamentFeeTrc: paid ? s.tournamentFeeTrc : {},
      tournamentSizes: s.tournamentSizes,
      rentalDurationsDays: s.rentalDurationsDays,
      turnTimerSeconds: s.turnTimerSeconds,
      reconnectGraceSeconds: s.reconnectGraceSeconds,
    });
  } catch (err) {
    return unavailable(err);
  }
}
