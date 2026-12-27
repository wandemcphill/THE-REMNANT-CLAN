import { NextResponse } from "next/server";
import { readJson, str, num, withBoard } from "@/lib/board-games/http";
import { WINNER_TAKES_ALL, type PrizeFormula } from "@/lib/board-games/finance";

export const runtime = "nodejs";

function resultResponse(result: { ok: boolean; status?: number; code?: string; message?: string; [key: string]: unknown }) {
  return result.ok
    ? NextResponse.json(result)
    : NextResponse.json({ ok: false, code: result.code, error: result.message }, { status: result.status ?? 400 });
}

function formulaOf(value: unknown): PrizeFormula {
  if (!value || typeof value !== "object") return WINNER_TAKES_ALL;
  const row = value as Partial<PrizeFormula>;
  return {
    presetId: row.presetId === "top_two_80_20" || row.presetId === "top_three_70_20_10" || row.presetId === "custom" ? row.presetId : "winner_takes_all",
    firstPlacePercent: Number.isInteger(row.firstPlacePercent) ? Number(row.firstPlacePercent) : 100,
    secondPlaceEnabled: row.secondPlaceEnabled === true,
    secondPlacePercent: row.secondPlaceEnabled === true && Number.isInteger(row.secondPlacePercent) ? Number(row.secondPlacePercent) : 0,
    thirdPlaceEnabled: row.thirdPlaceEnabled === true,
    thirdPlacePercent: row.thirdPlaceEnabled === true && Number.isInteger(row.thirdPlacePercent) ? Number(row.thirdPlacePercent) : 0,
  };
}

export async function GET(request: Request) {
  return withBoard(request, { optional: true }, async (rt, user) => {
    if (!rt.tournaments) return NextResponse.json({ ok: false, error: "Tournaments are unavailable." }, { status: 503 });
    return resultResponse(await rt.tournaments.list(user.userId));
  });
}

export async function POST(request: Request) {
  return withBoard(request, { write: true }, async (rt, user) => {
    if (!rt.tournaments) return NextResponse.json({ ok: false, error: "Tournaments are unavailable." }, { status: 503 });
    const body = await readJson(request);
    if (body instanceof Response) return body;
    return resultResponse(await rt.tournaments.create(user.userId, {
      name: str(body.name) ?? "",
      visibility: body.visibility === "private" ? "private" : "public",
      ruleset: str(body.ruleset) ?? "english_american",
      entryFee: num(body.entryFee) ?? 0,
      maxEntrants: num(body.maxEntrants) ?? 16,
      prizeFormula: formulaOf(body.prizeFormula),
    }));
  });
}
