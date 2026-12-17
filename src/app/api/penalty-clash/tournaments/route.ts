import { readJson, withMember } from "@/lib/penalty-clash/runtime";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return withMember(request, async ({ userId, svc }) => ({ tournaments: await svc.listTournaments(userId) }));
}

/** Creates a tournament; the organiser pays the creation fee (no entry fees, no prize pool). */
export async function POST(request: Request) {
  return withMember(request, async ({ userId, svc }) => svc.createTournament(userId, await readJson(request)), { status: 201 });
}