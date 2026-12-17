import { PcError } from "@/lib/penalty-clash/types";
import { readJson, withMember } from "@/lib/penalty-clash/runtime";

export const runtime = "nodejs";

/** Join a (possibly private) tournament by its join code. */
export async function POST(request: Request) {
  return withMember(request, async ({ userId, svc }) => {
    const body = (await readJson(request)) as { code?: unknown };
    if (typeof body.code !== "string" || body.code.trim().length < 4) {
      throw new PcError("invalid_request", "Enter the tournament join code.", 400);
    }
    return svc.joinTournament(userId, { code: body.code });
  });
}
