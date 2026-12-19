import { NextRequest, NextResponse } from "next/server";
import { readJsonBody, withAuthenticatedMember } from "@/lib/boxing/runtime";
import type { BoxerStance, FighterAppearance, FighterCosmetics, FightingStyle } from "@/lib/boxing/types";
import { ALLOWED_STANCES, ALLOWED_STYLES } from "@/lib/boxing/validation";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ fighterId: string }> },
) {
  const { fighterId } = await context.params;
  return withAuthenticatedMember(request, async ({ userId, service }) => {
    const fighter = await service.getFighterOwned(userId, fighterId);
    if (!fighter) {
      return NextResponse.json({ ok: false, error: "Fighter not found.", code: "NOT_FOUND" }, { status: 404 });
    }
    const matches = await service.listFighterMatches(fighterId, 20);
    return NextResponse.json({ ok: true, fighter, matches });
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ fighterId: string }> },
) {
  const { fighterId } = await context.params;
  return withAuthenticatedMember(request, async ({ userId, service }) => {
    const body = await readJsonBody(request);
    const fightingStyle = body.fightingStyle as FightingStyle | undefined;
    if (fightingStyle && !ALLOWED_STYLES.includes(fightingStyle)) {
      return NextResponse.json({ ok: false, error: "Invalid fighting style.", code: "VALIDATION_ERROR" }, { status: 400 });
    }
    const stance = body.stance as BoxerStance | undefined;
    if (stance && !ALLOWED_STANCES.includes(stance)) {
      return NextResponse.json({ ok: false, error: "Invalid stance.", code: "VALIDATION_ERROR" }, { status: 400 });
    }

    const fighter = await service.updateFighterProfile(userId, fighterId, {
      name: typeof body.name === "string" ? body.name : undefined,
      nickname: typeof body.nickname === "string" ? body.nickname : undefined,
      fightingStyle,
      stance,
      appearance:
        body.appearance && typeof body.appearance === "object"
          ? (body.appearance as Partial<FighterAppearance>)
          : undefined,
      equippedCosmetics:
        body.equippedCosmetics && typeof body.equippedCosmetics === "object"
          ? (body.equippedCosmetics as Partial<FighterCosmetics>)
          : undefined,
    });
    return NextResponse.json({ ok: true, fighter });
  });
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ fighterId: string }> },
) {
  const { fighterId } = await context.params;
  return withAuthenticatedMember(request, async ({ userId, service }) => {
    const result = await service.deleteFighter(userId, fighterId);
    return NextResponse.json({ ok: true, ...result });
  });
}
