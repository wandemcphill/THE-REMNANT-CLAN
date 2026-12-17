import { readJson, withMember } from "@/lib/penalty-clash/runtime";

export const runtime = "nodejs";

export async function GET(request: Request, ctx: { params: Promise<{ tournamentId: string }> }) {
  const { tournamentId } = await ctx.params;
  return withMember(request, ({ userId, svc }) => svc.tournamentView(userId, tournamentId));
}