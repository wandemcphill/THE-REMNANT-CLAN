import { readJson, withMember } from "@/lib/penalty-clash/runtime";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return withMember(request, ({ userId, svc }) => svc.careerOverview(userId));
}

/** Starts a paid Career session. Requires confirm=true, the quoted amount and an idempotency key. */
export async function POST(request: Request) {
  return withMember(request, async ({ userId, svc }) => svc.startCareer(userId, await readJson(request)), { status: 201 });
}