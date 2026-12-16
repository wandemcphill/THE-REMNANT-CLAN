import { withMember } from "@/lib/penalty-clash/runtime";

export const runtime = "nodejs";

/** Join the free, rated quick-match queue. Returns `waiting`, or `matched` with the match to open. */
export async function POST(request: Request) {
  return withMember(request, async ({ userId, svc }) => svc.queueJoin(userId));
}

/** Poll the queue. A `matched` answer is one-shot and launches the match if it is not live yet. */
export async function GET(request: Request) {
  return withMember(request, async ({ userId, svc }) => svc.queueStatus(userId));
}

export async function DELETE(request: Request) {
  return withMember(request, async ({ userId, svc }) => svc.queueLeave(userId));
}
