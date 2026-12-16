import { readJson, requireUser, respond, str, withService } from "@/lib/property-tycoon/http";

export const runtime = "nodejs";

/** Join a private/public room by its code. */
export async function POST(request: Request) {
  const user = await requireUser();
  if (user instanceof Response) return user;
  const body = await readJson(request);
  if (body instanceof Response) return body;
  const code = str(body.code);
  if (!code) return respond({ ok: false, status: 400, code: "BAD_REQUEST", message: "code is required" });
  return withService(async (svc) => respond(await svc.joinRoom(user.userId, { code })));
}