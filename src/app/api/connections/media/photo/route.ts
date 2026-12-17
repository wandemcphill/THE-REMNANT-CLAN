import { withConnectionsUser } from "@/lib/connections/runtime";
import { uploadPhoto } from "@/lib/connections/services/media";
import { LIMITS, fail } from "@/lib/connections/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** multipart/form-data: file (image), isPrivateAlbum ("1"). The original goes to the private bucket; only derivatives are ever served. */
export async function POST(request: Request) {
  return withConnectionsUser(request, async (deps, s) => {
    const declared = Number(request.headers.get("content-length") ?? 0);
    if (declared > LIMITS.maxPhotoBytes + 64 * 1024) return fail(413, "too_large", "Photo must be under 10 MB");
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return fail(400, "invalid_input", "Attach an image as `file`");
    const row = await uploadPhoto(deps, s.userId, { bytes: new Uint8Array(await file.arrayBuffer()), isPrivateAlbum: form?.get("isPrivateAlbum") === "1" });
    return { media: { id: row.id, kind: row.kind, isPrimary: row.isPrimary, isPrivateAlbum: row.isPrivateAlbum, moderationStatus: row.moderationStatus } };
  });
}
