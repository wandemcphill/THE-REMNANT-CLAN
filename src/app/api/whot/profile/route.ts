import { NextResponse } from "next/server";
import { readJson, respond, str, withWhot, publicIdentitiesOf } from "@/lib/whot/http";

export const runtime = "nodejs";

/** The signed-in player's preferences, stats, saved rulesets and (if any) live match to resume. */
export async function GET(request: Request) {
  return withWhot(request, {}, async (rt, user) => {
    const [prefs, stats, rulesets, active, identity] = await Promise.all([
      rt.profile.getPreferences(user.userId),
      rt.profile.stats(user.userId),
      rt.profile.listRulesets(user.userId),
      rt.matches.activeMatchFor(user.userId),
      publicIdentitiesOf([user.userId]).then((rows) => rows[0] ?? null),
    ]);
    return NextResponse.json({
      ok: true,
      userId: user.userId,
      displayName: identity?.displayName ?? (await rt.nameOf(user.userId)) ?? "Player",
      username: identity?.username ?? null,
      profilePhotoUrl: identity?.profilePhotoUrl ?? null,
      ...prefs,
      stats,
      rulesets: rulesets.map((r) => ({ id: r.id, name: r.name, ruleset: r.ruleset, createdAt: r.createdAt })),
      activeMatchId: active?.id ?? null,
    });
  });
}

export async function PATCH(request: Request) {
  return withWhot(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    return respond(await rt.profile.updatePreferences(user.userId, body));
  });
}

/** Saved custom rulesets (Rule Studio): POST { name, ruleset } saves, DELETE ?id= removes. */
export async function POST(request: Request) {
  return withWhot(request, { write: true }, async (rt, user) => {
    const body = await readJson(request);
    if (body instanceof Response) return body;
    return respond(await rt.profile.saveRuleset(user.userId, body.name, body.ruleset));
  });
}

export async function DELETE(request: Request) {
  return withWhot(request, { write: true }, async (rt, user) => {
    const id = str(new URL(request.url).searchParams.get("id")) ?? "";
    return respond(await rt.profile.deleteRuleset(user.userId, id));
  });
}
