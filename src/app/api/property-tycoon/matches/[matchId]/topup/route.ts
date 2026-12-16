import { readJson, requireUser, respond, str, withService } from "@/lib/property-tycoon/http";

export const runtime = "nodejs";

/** Capitalist top-up: priced from the server catalogue, debited through the ledger, then credited. */
export async function POST(request: Request, context: { params: Promise<{ matchId: string }> }) {
  const { matchId } = await context.params;
  const user = await requireUser();
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  return withService(async (svc) =>
    respond(
      await svc.topUp(user.userId, matchId, {
        packId: body.packId,
        requestId: body.requestId,
        seatToken: str(body.seatToken) ?? request.headers.get("x-ptt-seat-token"),
      })
    )
  );
}