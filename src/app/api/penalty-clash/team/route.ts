import { readJson, withMember } from "@/lib/penalty-clash/runtime";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return withMember(request, ({ userId, svc }) => svc.getTeamSetup(userId));
}

export async function PUT(request: Request) {
  return withMember(request, async ({ userId, svc }) => ({ lineup: await svc.saveTeamSetup(userId, await readJson(request)) }));
}