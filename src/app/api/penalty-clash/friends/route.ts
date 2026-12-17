import { withMember } from "@/lib/penalty-clash/runtime";

export const runtime = "nodejs";

/** Mutual-follow shortcut list. Any member can still be invited by username (blocks respected). */
export async function GET(request: Request) {
  return withMember(request, async ({ userId, svc }) => ({ friends: await svc.friendSuggestions(userId) }));
}