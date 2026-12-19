import { NextResponse } from "next/server";
import { resolveNextRequestArenaAuth } from "@/lib/arena/http-handlers";
import {
  getBoxingService,
  getMemberSpendableTrcBalance,
  handleBoxingError,
} from "@/lib/boxing/runtime";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const service = getBoxingService();
    const [settings, items, auth] = await Promise.all([
      service.getSettings(),
      service.listCatalog(false),
      resolveNextRequestArenaAuth(),
    ]);

    const [inventory, spendableTrcBalance] = auth.userId
      ? await Promise.all([
          service.listUserInventory(auth.userId),
          getMemberSpendableTrcBalance(auth.userId),
        ])
      : [[], null];

    return NextResponse.json({
      ok: true,
      livePurchasingEnabled:
        settings.enabled && settings.shopLivePurchasingEnabled && settings.pricesEnabled,
      pricingVersion: settings.pricingVersion,
      items,
      inventory,
      spendableTrcBalance,
    });
  } catch (err) {
    return handleBoxingError(err);
  }
}
