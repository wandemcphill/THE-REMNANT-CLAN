import { readJson, respond, str, withLudo } from "@/lib/ludo/http";
import type { RulesetId } from "@/lib/games/ludo/types";

export const runtime = "nodejs";

/** GET: my tournaments and open invitations. */
export async function GET(request: Request) {
  return withLudo(request, {}, async (rt, user) => {
    const mine = await rt.tournaments.listMine(user.userId);
    const invites = await rt.tournaments.listInvites(user.userId);
    if (!mine.ok) return respond(mine);
    return respond({ ...mine, invites: invites.ok ? invites.invites : [] });
  });
}

/** POST { name, rulesetId, size, startsAtMs } => creates a tournament (organiser pays once when paid features are on). */
export async function POST(request: Request) {
  return withLudo(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    return respond(
      await rt.tournaments.create(user.userId, {
        name: str(body.name) ?? "",
        rulesetId: str(body.rulesetId) as RulesetId,
        size: Number(body.size),
        startsAtMs: Number(body.startsAtMs),
        tableSize: Number(body.tableSize ?? 4),
        qualifiersPerTable: Number(body.qualifiersPerTable ?? 1),
        finalTableSize: body.finalTableSize === undefined ? undefined : Number(body.finalTableSize),
      })
    );
  });
}
