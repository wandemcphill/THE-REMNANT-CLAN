import { readJson, respond, str, withLudo } from "@/lib/ludo/http";
import type { Difficulty, RulesetId } from "@/lib/games/ludo/types";

export const runtime = "nodejs";

/** GET: my rooms and pending invitations. */
export async function GET(request: Request) {
  return withLudo(request, {}, async (rt, user) => respond(await rt.rooms.listMine(user.userId)));
}

/** POST { name, rulesetId, playerCount, aiFill?, aiDifficulty? } => creates a room (host pays once when paid features are on). */
export async function POST(request: Request) {
  return withLudo(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    return respond(
      await rt.rooms.create(user.userId, {
        name: str(body.name) ?? "",
        rulesetId: str(body.rulesetId) as RulesetId,
        playerCount: Number(body.playerCount),
        aiFill: body.aiFill === true,
        aiDifficulty: str(body.aiDifficulty) as Difficulty | undefined,
      })
    );
  });
}
