import { NextResponse } from "next/server";
import { WINNER_TAKES_ALL, type PrizeFormula } from "@/lib/board-games/finance";
import { bool, num, readJson, respond, str, withBoard } from "@/lib/board-games/http";
import type { GameId } from "@/lib/board-games/model";
import type { CreateRoomInput } from "@/lib/board-games/service";

export const runtime = "nodejs";

function gameOf(value: unknown): GameId | null {
  return value === "scrabble" || value === "checkers" ? value : null;
}

function formulaOf(value: unknown): PrizeFormula {
  if (!value || typeof value !== "object") return WINNER_TAKES_ALL;
  const row = value as PrizeFormula;
  if (!Number.isInteger(row.firstPlacePercent)) return WINNER_TAKES_ALL;
  return row;
}

export async function GET(request: Request) {
  return withBoard(request, { optional: true }, async (rt, user) => {
    const q = new URL(request.url).searchParams;
    const game = gameOf(q.get("game") ?? undefined);
    const statusParam = q.get("status");
    const status = statusParam === "in_progress" || statusParam === "all" ? statusParam : "open";
    const visParam = q.get("visibility");
    const visibility = visParam === "public" || visParam === "private" || visParam === "all" ? visParam : undefined;
    const rooms = await rt.games.listRooms({
      game: game ?? undefined,
      status,
      visibility,
      free: q.get("free") === "1",
      wagered: q.get("wagered") === "1",
      minBuyIn: q.get("min") ? Number(q.get("min")) : undefined,
      maxBuyIn: q.get("max") ? Number(q.get("max")) : undefined,
      available: q.get("available") === "1",
      ruleset: q.get("ruleset") || undefined,
      entry: q.get("entry") ? Number(q.get("entry")) : undefined,
      playerCount: q.get("players") ? Number(q.get("players")) : undefined,
      spectators: q.get("spectators") === "1" ? true : q.get("spectators") === "0" ? false : undefined,
      rating: q.get("rating") ? Number(q.get("rating")) : undefined,
      q: q.get("q") || undefined,
      mineUserId: user.userId !== "guest" ? user.userId : undefined,
    });
    return NextResponse.json({ ok: true, rooms });
  });
}

export async function POST(request: Request) {
  return withBoard(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const game = gameOf(body.game);
    const ruleset = str(body.ruleset);
    if (!game || !ruleset) return NextResponse.json({ ok: false, error: "Choose a game and a ruleset." }, { status: 400 });
    const input: CreateRoomInput = {
      game,
      name: str(body.name) ?? "",
      visibility: body.visibility === "private" ? "private" : "public",
      entryFee: num(body.entryFee) ?? 0,
      maxPlayers: num(body.maxPlayers),
      ruleset,
      turnTimerSeconds: num(body.turnTimerSeconds),
      matchDurationMinutes: num(body.matchDurationMinutes),
      allowSpectators: bool(body.allowSpectators),
      allowSpectatorChat: bool(body.allowSpectatorChat),
      spectatorDelaySeconds: num(body.spectatorDelaySeconds),
      formula: formulaOf(body.formula),
      ratingMin: num(body.ratingMin) ?? null,
      ratingMax: num(body.ratingMax) ?? null,
      termsAccepted: bool(body.termsAccepted),
      rentalDurationHours: num(body.rentalDurationHours) === 48 ? 48 : 24,
      rentalTermsAccepted: bool(body.rentalTermsAccepted),
    };
    return respond(await rt.games.createRoom(user.userId, input));
  });
}
