import { withConnectionsUser } from "@/lib/connections/runtime";
import { uploadVideo } from "@/lib/connections/services/media";
import { LIMITS, fail } from "@/lib/connections/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * multipart/form-data: file (video), poster (image frame), durationSeconds, isIntro ("1"), isPrivateAlbum ("1").
 * Without a reveal grant viewers only ever receive the server-blurred poster, never the file.
 */
export async function POST(request: Request) {
  return withConnectionsUser(request, async (deps, s) => {
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > LIMITS.maxVideoBytes + 2 * 1024 * 1024) return fail(413, "too_large", "Video is too large");
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    const poster = form?.get("poster");
    if (!(file instanceof File) || !(poster instanceof File)) return fail(400, "invalid_input", "Attach `file` (video) and `poster` (image)");
    const row = await uploadVideo(deps, s.userId, {
      bytes: new Uint8Array(await file.arrayBuffer()), poster: new Uint8Array(await poster.arrayBuffer()),
      durationSeconds: Number(form?.get("durationSeconds")), isIntro: form?.get("isIntro") === "1", isPrivateAlbum: form?.get("isPrivateAlbum") === "1",
    });
    return { media: { id: row.id, kind: row.kind, isIntro: row.isIntro, durationSeconds: row.durationSeconds, moderationStatus: row.moderationStatus } };
  });
}
