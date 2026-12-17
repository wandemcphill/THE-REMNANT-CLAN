import { NextResponse } from "next/server";
import { readJson, respond, str, withLudo } from "@/lib/ludo/http";

export const runtime = "nodejs";

/** GET: catalogue with my ownership, rentals and equipped slots. */
export async function GET(request: Request) {
  return withLudo(request, {}, async (rt, user) => respond(await rt.themes.catalogue(user.userId)));
}

/** POST { action: "equip", themeId } | { action: "purchase", themeId, mode, rentalDays?, requestId } (always for the caller only). */
export async function POST(request: Request) {
  return withLudo(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    if (body.action === "equip") return respond(await rt.themes.equip(user.userId, str(body.themeId) ?? ""));
    if (body.action === "purchase") {
      return respond(
        await rt.themes.purchase(user.userId, {
          themeId: str(body.themeId) ?? "",
          mode: str(body.mode) as "permanent" | "rental",
          rentalDays: typeof body.rentalDays === "number" ? body.rentalDays : undefined,
          requestId: str(body.requestId) ?? "",
        })
      );
    }
    return NextResponse.json({ ok: false, error: "Unknown theme action" }, { status: 400 });
  });
}
