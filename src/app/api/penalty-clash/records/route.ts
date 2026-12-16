import { readJson, withMember } from "@/lib/penalty-clash/runtime";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return withMember(request, ({ userId, svc }) => svc.records(userId));
}