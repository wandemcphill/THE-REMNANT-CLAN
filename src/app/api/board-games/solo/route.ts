import { NextResponse } from "next/server";
import { readJson, respond, str, withBoard } from "@/lib/board-games/http";
import type { MoveInput } from "@/lib/board-games/service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withBoard(request, { write: true, optional: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    const game = str(body.game) === "checkers" ? "checkers" : "scrabble";
    const ruleset = str(body.ruleset) ?? (game === "checkers" ? "english_american" : "standard_english");
    const action = str(body.action);

    if (action === "record") {
      return respond(await rt.games.recordSoloResult(user.userId, { game, ruleset, won: Boolean(body.won) }));
    }

    const sessionId = str(body.sessionId);
    if (!sessionId || !/^[A-Za-z0-9_-]{8,64}$/.test(sessionId)) {
      return NextResponse.json({ ok: false, error: "Missing solo session." }, { status: 400 });
    }
    if (action === "start") {
      const difficulty = str(body.difficulty);
      return respond(await rt.games.startSolo(sessionId, {
        game,
        ruleset,
        difficulty: difficulty === "intermediate" || difficulty === "expert" ? difficulty : "beginner",
      }));
    }
    return respond(await rt.games.soloAct(sessionId, body as unknown as MoveInput));
  });
}
