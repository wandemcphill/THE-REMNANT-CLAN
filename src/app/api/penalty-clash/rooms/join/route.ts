import { readJson, withMember } from "@/lib/penalty-clash/runtime";

export const runtime = "nodejs";

export async function POST(request: Request) {
  return withMember(request, async ({ userId, svc }) => {
    const body = (await readJson(request)) as { code?: unknown };
    return { room: await svc.joinRoomByCode(userId, body.code) };
  });
}