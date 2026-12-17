import { respond, withWhot } from "@/lib/whot/http";

export const runtime = "nodejs";

/** Room detail by id or share code. Private rooms need the code (or a seat/host/waitlist spot) or a passcode. */
export async function GET(request: Request, context: { params: Promise<{ roomId: string }> }) {
  const { roomId } = await context.params;
  return withWhot(request, {}, async (rt, user) => {
    const q = new URL(request.url).searchParams;
    return respond(await rt.rooms.detail(roomId, user.userId, { code: q.get("code") ?? undefined, passcode: q.get("passcode") ?? undefined }));
  });
}
