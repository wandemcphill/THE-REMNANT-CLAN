import { NextResponse } from "next/server";
import {
  getQuizArenaRuntime,
  resolveQuizArenaAuth,
  unauthorizedResponse,
} from "@/lib/quiz-arena/runtime";
import type {
  TournamentFilters,
  TournamentMatchFormat,
  TournamentSettings,
  TournamentStatus,
} from "@/games/trc-quiz-arena/tournaments/types";
import type { CompetitiveMode } from "@/games/trc-quiz-arena/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await resolveQuizArenaAuth();
  const rt = getQuizArenaRuntime();
  const { searchParams } = new URL(request.url);

  const matchFormatRaw = searchParams.get("matchFormat");
  const filters: TournamentFilters = {
    searchQuery: searchParams.get("q") ?? "",
    competitiveMode:
      (searchParams.get("mode") as CompetitiveMode | "ALL" | null) ?? "ALL",
    matchFormat:
      matchFormatRaw && ["2", "3", "4", "6"].includes(matchFormatRaw)
        ? (Number(matchFormatRaw) as TournamentMatchFormat)
        : "ALL",
    entryType:
      (searchParams.get("entryType") as "FREE" | "COIN_ENTRY" | "ALL" | null) ?? "ALL",
    lockFilter:
      (searchParams.get("lockFilter") as "OPEN" | "LOCKED" | "ALL" | null) ?? "ALL",
    status:
      (searchParams.get("status") as TournamentStatus | "ALL" | null) ?? "ALL",
  };

  const [discoverable, mine] = await Promise.all([
    rt.tournaments.listDiscoverable(filters, auth.userId),
    rt.tournaments.getMyTournaments(auth.userId),
  ]);

  return NextResponse.json({
    ok: true,
    tournaments: discoverable,
    mine,
  });
}

export async function POST(request: Request) {
  const auth = await resolveQuizArenaAuth();
  if (!auth.userId) {
    return unauthorizedResponse("Sign in with your TRC account to create a tournament.");
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON body." }, { status: 400 });
  }

  const settings = (body.settings ?? body) as TournamentSettings;
  const rt = getQuizArenaRuntime();
  const res = await rt.tournaments.createTournament({
    organizerId: auth.userId,
    settings,
  });

  if (!res.ok) {
    return NextResponse.json(
      { ok: false, code: res.code, error: res.error },
      { status: res.status }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      tournament: res.tournament,
      revealedOneTimeRoomCode: res.revealedOneTimeRoomCode,
    },
    { status: 201 }
  );
}
