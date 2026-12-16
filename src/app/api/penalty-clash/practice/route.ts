import { readJson, withMember } from "@/lib/penalty-clash/runtime";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withMember(request, async ({ userId, svc }) => svc.startPractice(userId, await readJson(request)), { status: 201 });
}