import { readJson, withMember } from "@/lib/penalty-clash/runtime";

export const runtime = "nodejs";

export async function GET(request: Request) {
  return withMember(request, ({ userId, svc }) => svc.myRooms(userId));
}

/** Creates a room. Spends the quoted fee only with confirm=true, the quoted amount and an idempotency key. */
export async function POST(request: Request) {
  return withMember(request, async ({ userId, svc }) => svc.createRoom(userId, await readJson(request)), { status: 201 });
}