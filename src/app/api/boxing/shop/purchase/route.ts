import { NextRequest, NextResponse } from "next/server";
import { readJsonBody, withAuthenticatedMember } from "@/lib/boxing/runtime";
import { sanitizeText } from "@/lib/boxing/validation";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  return withAuthenticatedMember(request, async ({ userId, service }) => {
    const body = await readJsonBody(request);
    if (body.confirmed !== true) {
      return NextResponse.json(
        {
          ok: false,
          error: "Explicit purchase confirmation is required before debiting TRC Coin.",
          code: "CONFIRMATION_REQUIRED",
        },
        { status: 400 },
      );
    }

    const itemId = sanitizeText(body.itemId, 64);
    const idempotencyKey = sanitizeText(body.idempotencyKey, 120);
    const fighterId = typeof body.fighterId === "string" ? sanitizeText(body.fighterId, 64) : null;
    const targetTechniqueId =
      typeof body.targetTechniqueId === "string"
        ? sanitizeText(body.targetTechniqueId, 64)
        : null;

    if (!itemId || !idempotencyKey) {
      return NextResponse.json(
        { ok: false, error: "itemId and idempotencyKey are required.", code: "VALIDATION_ERROR" },
        { status: 400 },
      );
    }

    // Never trust client-submitted priceTrc or entitlement flags; server DB resolves price authoritatively
    const result = await service.purchaseCatalogItem({
      userId,
      itemId,
      idempotencyKey,
      fighterId,
      targetTechniqueId,
    });

    return NextResponse.json(result);
  });
}
