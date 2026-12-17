import { readJson, withMember } from "@/lib/penalty-clash/runtime";

export const runtime = "nodejs";

export async function PUT(request: Request) {
  return withMember(request, async ({ userId, svc }) => {
    await svc.saveCareerIdentity(userId, await readJson(request));
    return { ok: true };
  });
}