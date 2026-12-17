import { readJson, withMember } from "@/lib/penalty-clash/runtime";

export const runtime = "nodejs";

export async function POST(request: Request, ctx: { params: Promise<{ tournamentId: string; fixtureKey: string }> }) {
  const { tournamentId, fixtureKey } = await ctx.params;
  return withMember(request, ({ userId, svc }) => svc.checkInFixture(userId, tournamentId, decodeURIComponent(fixtureKey)));
}