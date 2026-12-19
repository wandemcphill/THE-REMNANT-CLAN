import { NextResponse } from "next/server";
import { resolveNextRequestArenaAuth } from "@/lib/arena/http-handlers";
import {
  BODY_TYPE_MODIFIERS,
  FIGHTING_STYLE_INFO,
  TECHNIQUE_CATALOG,
} from "@/lib/boxing/rules";
import {
  getBoxingService,
  getMemberSpendableTrcBalance,
  handleBoxingError,
} from "@/lib/boxing/runtime";
import { SKIN_TONES } from "@/lib/boxing/validation";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const service = getBoxingService();
    const [settings, auth] = await Promise.all([
      service.getSettings(),
      resolveNextRequestArenaAuth(),
    ]);
    const spendableTrcBalance = auth.userId
      ? await getMemberSpendableTrcBalance(auth.userId)
      : null;

    return NextResponse.json({
      ok: true,
      authenticated: Boolean(auth.userId),
      spendableTrcBalance,
      settings,
      fightingStyles: FIGHTING_STYLE_INFO,
      bodyTypes: BODY_TYPE_MODIFIERS,
      techniques: TECHNIQUE_CATALOG,
      skinTones: SKIN_TONES,
    });
  } catch (err) {
    return handleBoxingError(err);
  }
}
