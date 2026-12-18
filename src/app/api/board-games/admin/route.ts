import { NextResponse } from "next/server";
import { bool, num, readJson, respond, str, withBoard } from "@/lib/board-games/http";
import type { DisputeStatus, GameId } from "@/lib/board-games/model";

export const runtime = "nodejs";

const DISPUTE_STATUSES = new Set<DisputeStatus>(["open", "reviewing", "upheld", "dismissed"]);

export async function GET(request: Request) {
  return withBoard(request, { staff: true }, async (rt) => {
    const game = new URL(request.url).searchParams.get("game");
    const picked = game === "scrabble" || game === "checkers" ? (game as GameId) : undefined;
    return NextResponse.json({ ok: true, ...(await rt.games.adminOverview(picked)) });
  });
}

export async function POST(request: Request) {
  return withBoard(request, { staff: true, write: true }, async (rt) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const action = str(body.action);

    if (action === "dispute") {
      const disputeId = str(body.disputeId) ?? str(body.id);
      const status = str(body.status) as DisputeStatus | undefined;
      if (!disputeId || !status || !DISPUTE_STATUSES.has(status)) {
        return NextResponse.json({ ok: false, error: "Provide a valid dispute id and status." }, { status: 400 });
      }
      return respond(await rt.games.adminResolveDispute(disputeId, status, str(body.resolutionNote) ?? ""));
    }

    const game = body.game === "checkers" ? "checkers" : body.game === "scrabble" ? "scrabble" : null;
    if (!game) return NextResponse.json({ ok: false, error: "Choose a game." }, { status: 400 });

    if (action === "suspend") {
      const target = str(body.userId) ?? str(body.handle);
      if (!target) return NextResponse.json({ ok: false, error: "Choose a user." }, { status: 400 });
      return respond(await rt.games.adminSuspend(game, target, str(body.reason) ?? "Suspended from board games", num(body.untilAt) ?? null));
    }

    if (action === "unsuspend") {
      const target = str(body.userId) ?? str(body.handle);
      if (!target) return NextResponse.json({ ok: false, error: "Choose a user." }, { status: 400 });
      return respond(await rt.games.adminUnsuspend(game, target));
    }

    return respond(await rt.games.adminUpdate(game, {
      enabled: bool(body.enabled),
      wageringEnabled: bool(body.wageringEnabled),
      commissionBps: num(body.commissionBps),
      minBuyIn: num(body.minBuyIn),
      maxBuyIn: num(body.maxBuyIn),
      rulesets: Array.isArray(body.rulesets) ? body.rulesets.filter((item): item is string => typeof item === "string") : undefined,
      spectatorsEnabled: bool(body.spectatorsEnabled),
      defaultSpectatorDelay: num(body.defaultSpectatorDelay),
      minTurnTimer: num(body.minTurnTimer),
      maxTurnTimer: num(body.maxTurnTimer),
      minMatchMinutes: num(body.minMatchMinutes),
      maxMatchMinutes: num(body.maxMatchMinutes),
      nigerianPackEnabled: bool(body.nigerianPackEnabled),
    }));
  });
}
