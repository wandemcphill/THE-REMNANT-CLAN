/**
 * Private media pipeline. Originals live in a private bucket; blur/silhouette derivatives are produced SERVER-SIDE
 * at upload and the browser only ever receives the variant the viewer is entitled to, through a short-lived signed
 * URL. Nothing here is a CSS effect: a viewer who is not entitled to the clear image is never sent it.
 */
import { randomUUID } from "node:crypto";
import { fail, LIMITS } from "../settings";
import type { MediaRow, PhotoPermissionRow, ProfileRow } from "../types";
import type { Deps } from "./deps";
import { loadFacts, requireViewer } from "./facts";
import { enqueueProfileEvent } from "./jobs";
import { refreshDerived } from "./profile";
import { audit, needUuid, pairKey } from "./util";

export type Variant = "display" | "blurred" | "silhouette";
export interface MediaView {
  id: string; kind: "photo" | "video"; variant: Variant | "poster"; url: string | null; posterUrl: string | null;
  playable: boolean; isPrimary: boolean; isIntro: boolean; isPrivateAlbum: boolean; locked: boolean; durationSeconds: number | null;
}

// ------------------------------------------------------------------ content sniffing (never trust the declared type)
export function sniffImage(b: Uint8Array): "image/jpeg" | "image/png" | "image/webp" | null {
  if (b.length > 12 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 12 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return "image/png";
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return "image/webp";
  return null;
}
export function sniffVideo(b: Uint8Array): "video/mp4" | "video/webm" | "video/quicktime" | null {
  if (b.length > 12 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) {
    return b[8] === 0x71 && b[9] === 0x74 ? "video/quicktime" : "video/mp4";
  }
  if (b.length > 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "video/webm";
  return null;
}

const storage = (deps: Deps) => deps.media ?? fail(503, "media_unavailable", "Media storage is not configured");

async function liveCount(deps: Deps, userId: string, kind: "photo" | "video") {
  return deps.store.count("media", { ownerUserId: userId, kind, moderationStatus: { in: ["pending", "approved"] } });
}

export async function uploadPhoto(deps: Deps, userId: string, input: { bytes: Uint8Array; isPrivateAlbum?: boolean }): Promise<MediaRow> {
  await requireViewer(deps, userId);
  const s = storage(deps);
  if (!deps.images) return fail(503, "media_unavailable", "Image processing is not configured");
  if (input.bytes.byteLength === 0 || input.bytes.byteLength > LIMITS.maxPhotoBytes) return fail(413, "too_large", "Photo must be under 10 MB");
  const mime = sniffImage(input.bytes);
  if (!mime) return fail(415, "unsupported_media", "Upload a JPEG, PNG or WebP image");
  if ((await liveCount(deps, userId, "photo")) >= LIMITS.maxPhotos) return fail(409, "media_cap", `You can upload up to ${LIMITS.maxPhotos} photos`);

  const id = randomUUID();
  const base = `${userId}/${id}`;
  let derived;
  try {
    derived = await deps.images.derive(input.bytes);
  } catch {
    return fail(422, "image_invalid", "That image could not be processed. Try another photo.");
  }
  const keys = { original: `originals/${base}`, display: `derived/${base}/display.jpg`, blurred: `derived/${base}/blurred.jpg`, silhouette: `derived/${base}/silhouette.jpg` };
  try {
    await s.put(keys.original, input.bytes, mime);
    await s.put(keys.display, derived.display, "image/jpeg");
    await s.put(keys.blurred, derived.blurred, "image/jpeg");
    await s.put(keys.silhouette, derived.silhouette, "image/jpeg");
  } catch (e) {
    await s.remove(Object.values(keys)).catch(() => undefined);
    throw e;
  }
  const hasPrimary = (await deps.store.count("media", { ownerUserId: userId, kind: "photo", isPrimary: true, isPrivateAlbum: false, moderationStatus: { in: ["pending", "approved"] } })) > 0;
  const isAlbum = input.isPrivateAlbum === true;
  try {
    const row = await deps.store.insert("media", {
      id, ownerUserId: userId, kind: "photo", isIntro: false, originalKey: keys.original, displayKey: keys.display,
      blurredKey: keys.blurred, silhouetteKey: keys.silhouette, posterKey: null, mimeType: mime, sizeBytes: input.bytes.byteLength,
      durationSeconds: null, isPrimary: !hasPrimary && !isAlbum, isPrivateAlbum: isAlbum, sortOrder: await liveCount(deps, userId, "photo"),
      moderationStatus: "pending", moderationReason: null, moderatedBy: null, moderatedAt: null, createdAt: deps.now(),
    });
    await refreshDerived(deps, userId);
    return row;
  } catch (e) {
    await s.remove(Object.values(keys)).catch(() => undefined);
    // The DB cap trigger is the final authority when two uploads race.
    if (e instanceof Error && /maximum of 10/.test(e.message)) return fail(409, "media_cap", `You can upload up to ${LIMITS.maxPhotos} photos`);
    throw e;
  }
}

export async function uploadVideo(
  deps: Deps, userId: string,
  input: { bytes: Uint8Array; poster: Uint8Array; durationSeconds: number; isIntro?: boolean; isPrivateAlbum?: boolean },
): Promise<MediaRow> {
  await requireViewer(deps, userId);
  const s = storage(deps);
  if (!deps.images) return fail(503, "media_unavailable", "Image processing is not configured");
  const isIntro = input.isIntro === true;
  const max = isIntro ? LIMITS.maxIntroVideoSeconds : LIMITS.maxVideoSeconds;
  const dur = Number(input.durationSeconds);
  if (!Number.isFinite(dur) || dur <= 0 || dur > max) return fail(400, "invalid_duration", `Video must be at most ${max} seconds`);
  if (input.bytes.byteLength === 0 || input.bytes.byteLength > LIMITS.maxVideoBytes) return fail(413, "too_large", "Video is too large");
  const mime = sniffVideo(input.bytes);
  if (!mime) return fail(415, "unsupported_media", "Upload an MP4, WebM or MOV video");
  if (!sniffImage(input.poster)) return fail(415, "unsupported_media", "A poster frame is required");
  if ((await liveCount(deps, userId, "video")) >= LIMITS.maxVideos) return fail(409, "media_cap", `You can upload up to ${LIMITS.maxVideos} videos`);
  if (isIntro && (await deps.store.count("media", { ownerUserId: userId, isIntro: true, moderationStatus: { in: ["pending", "approved"] } })) > 0) {
    return fail(409, "intro_exists", "Replace your existing intro video first");
  }

  const id = randomUUID();
  const base = `${userId}/${id}`;
  let poster;
  try {
    poster = await deps.images.derive(input.poster);
  } catch {
    return fail(422, "image_invalid", "The poster frame could not be processed");
  }
  const keys = { original: `originals/${base}`, poster: `derived/${base}/poster-blurred.jpg` };
  try {
    await s.put(keys.original, input.bytes, mime);
    // The ONLY image ever shown for a video without a reveal grant is this server-blurred poster.
    await s.put(keys.poster, poster.blurred, "image/jpeg");
  } catch (e) {
    await s.remove(Object.values(keys)).catch(() => undefined);
    throw e;
  }
  try {
    const row = await deps.store.insert("media", {
      id, ownerUserId: userId, kind: "video", isIntro, originalKey: keys.original, displayKey: null, blurredKey: null, silhouetteKey: null,
      posterKey: keys.poster, mimeType: mime, sizeBytes: input.bytes.byteLength, durationSeconds: Math.round(dur * 100) / 100,
      isPrimary: false, isPrivateAlbum: input.isPrivateAlbum === true, sortOrder: 0, moderationStatus: "pending", moderationReason: null,
      moderatedBy: null, moderatedAt: null, createdAt: deps.now(),
    });
    if (isIntro) await deps.store.update("profiles", { userId }, { introVideoMediaId: id, updatedAt: deps.now() });
    return row;
  } catch (e) {
    await s.remove(Object.values(keys)).catch(() => undefined);
    if (e instanceof Error && /maximum of 3|intro/.test(e.message)) return fail(409, "media_cap", e.message);
    throw e;
  }
}

export async function removeMedia(deps: Deps, userId: string, mediaId: string) {
  needUuid(mediaId, "media id");
  const m = await deps.store.one("media", { id: mediaId, ownerUserId: userId });
  if (!m || m.moderationStatus === "removed") return fail(404, "not_found", "Media not found");
  await deps.store.update("media", { id: mediaId }, { moderationStatus: "removed", isPrimary: false });
  await deps.media?.remove([m.originalKey, m.displayKey, m.blurredKey, m.silhouetteKey, m.posterKey].filter((k): k is string => Boolean(k))).catch(() => undefined);
  if (m.isIntro) await deps.store.update("profiles", { userId }, { introVideoMediaId: null, updatedAt: deps.now() });
  if (m.isPrimary) {
    const next = (await deps.store.select("media", { ownerUserId: userId, kind: "photo", isPrivateAlbum: false, moderationStatus: { in: ["pending", "approved"] } }, { order: ["sortOrder", "asc"], limit: 1 }))[0];
    if (next) await deps.store.update("media", { id: next.id }, { isPrimary: true });
  }
  await refreshDerived(deps, userId);
}

export async function setPrimary(deps: Deps, userId: string, mediaId: string) {
  const m = await deps.store.one("media", { id: needUuid(mediaId), ownerUserId: userId, kind: "photo" });
  if (!m || m.isPrivateAlbum || !["pending", "approved"].includes(m.moderationStatus)) return fail(404, "not_found", "Photo not found");
  await deps.store.update("media", { ownerUserId: userId, isPrimary: true }, { isPrimary: false });
  await deps.store.update("media", { id: mediaId }, { isPrimary: true });
}

// ------------------------------------------------------------------ moderation (admin surface calls this)
export async function moderateMedia(
  deps: Deps, actor: { id: string; role: string }, mediaId: string, decision: "approved" | "rejected" | "removed", reason: string,
) {
  const m = await deps.store.one("media", { id: needUuid(mediaId, "media id") });
  if (!m) return fail(404, "not_found", "Media not found");
  if (decision !== "approved" && reason.trim().length < 3) return fail(400, "reason_required", "A reason is required");
  await deps.store.update("media", { id: mediaId }, { moderationStatus: decision, moderationReason: reason || null, moderatedBy: actor.id, moderatedAt: deps.now(), ...(decision !== "approved" ? { isPrimary: false } : {}) });
  await audit(deps, actor, `media_${decision}`, "media", mediaId, { owner: m.ownerUserId, reason });
  await refreshDerived(deps, m.ownerUserId);
  await enqueueProfileEvent(deps, m.ownerUserId, "profile_updated");
}

// ------------------------------------------------------------------ reveal permissions
export async function grantPhotoAccess(
  deps: Deps, ownerId: string, granteeId: string, scope: PhotoPermissionRow["scope"], mediaIds: string[] = [],
) {
  if (ownerId === granteeId) return fail(400, "invalid_target", "Invalid recipient");
  const [ua, ub] = pairKey(ownerId, granteeId);
  const match = await deps.store.one("matches", { userA: ua, userB: ub, status: "active" });
  if (!match) return fail(403, "no_match", "You can reveal photos only to someone you are connected with");
  if (scope !== "private_album") {
    if (mediaIds.length === 0) return fail(400, "invalid_input", "Choose the photos to reveal");
    const own = await deps.store.select("media", { id: { in: mediaIds }, ownerUserId: ownerId, kind: "photo" });
    if (own.length !== new Set(mediaIds).size) return fail(400, "invalid_input", "Some photos are not yours");
  }
  await deps.store.update("photoPermissions", { ownerUserId: ownerId, granteeUserId: granteeId, scope, revokedAt: null }, { revokedAt: deps.now() });
  const row = await deps.store.insert("photoPermissions", { ownerUserId: ownerId, granteeUserId: granteeId, scope, mediaIds: scope === "private_album" ? [] : mediaIds, grantedAt: deps.now(), revokedAt: null });
  await audit(deps, { id: ownerId }, "photo_access_granted", "photo_permission", row.id, { grantee: granteeId, scope });
  return row;
}

export async function revokePhotoAccess(deps: Deps, ownerId: string, granteeId: string) {
  const n = await deps.store.update("photoPermissions", { ownerUserId: ownerId, granteeUserId: granteeId, revokedAt: null }, { revokedAt: deps.now() });
  await audit(deps, { id: ownerId }, "photo_access_revoked", "photo_permission", null, { grantee: granteeId, count: n.length });
  return { revoked: n.length };
}

// ------------------------------------------------------------------ delivery
interface Grants { album: boolean; ids: Set<string> }
async function grantsFor(deps: Deps, ownerId: string, viewerId: string): Promise<Grants> {
  const rows = await deps.store.select("photoPermissions", { ownerUserId: ownerId, granteeUserId: viewerId, revokedAt: null });
  const g: Grants = { album: false, ids: new Set() };
  for (const r of rows) {
    if (r.scope === "private_album") g.album = true;
    for (const id of r.mediaIds) g.ids.add(id);
  }
  return g;
}

/** Pure authorisation: which variant (if any) may this viewer receive? */
export function variantFor(
  owner: Pick<ProfileRow, "photoMode">, m: MediaRow, viewer: { isOwner: boolean; grants: Grants },
): Variant | null {
  if (viewer.isOwner) return "display";
  if (m.moderationStatus !== "approved") return null;
  const granted = viewer.grants.album || viewer.grants.ids.has(m.id);
  if (m.isPrivateAlbum) return granted ? "display" : null;
  if (granted) return "display";
  return owner.photoMode === "normal" ? "display" : owner.photoMode === "face_blurred" ? "blurred" : "silhouette";
}

const keyFor = (m: MediaRow, v: Variant) => (v === "display" ? m.displayKey : v === "blurred" ? m.blurredKey : m.silhouetteKey);

export async function viewMedia(deps: Deps, m: MediaRow, owner: Pick<ProfileRow, "photoMode">, viewer: { isOwner: boolean; grants: Grants }): Promise<MediaView | null> {
  const ttl = LIMITS.signedUrlTtlSeconds;
  const base = { id: m.id, kind: m.kind, isPrimary: m.isPrimary, isIntro: m.isIntro, isPrivateAlbum: m.isPrivateAlbum, durationSeconds: m.durationSeconds };
  if (m.moderationStatus === "removed" || m.moderationStatus === "rejected") return null;
  if (m.kind === "photo") {
    const v = variantFor(owner, m, viewer);
    if (!v) return m.isPrivateAlbum && m.moderationStatus === "approved" ? { ...base, variant: "silhouette", url: null, posterUrl: null, playable: false, locked: true } : null;
    const key = keyFor(m, v);
    if (!key || !deps.media) return null;
    return { ...base, variant: v, url: await deps.media.sign(key, ttl), posterUrl: null, playable: false, locked: false };
  }
  // video: clear playback only when the viewer may see the clear person; otherwise a server-blurred poster, never the file
  if (m.moderationStatus !== "approved" && !viewer.isOwner) return null;
  const granted = viewer.grants.album || viewer.grants.ids.has(m.id);
  const clear = viewer.isOwner || ((owner.photoMode === "normal" || granted) && (!m.isPrivateAlbum || granted));
  if (m.isPrivateAlbum && !clear) return { ...base, variant: "poster", url: null, posterUrl: null, playable: false, locked: true };
  if (!deps.media) return null;
  return {
    ...base, variant: clear ? "display" : "poster",
    url: clear ? await deps.media.sign(m.originalKey, ttl) : null,
    posterUrl: m.posterKey ? await deps.media.sign(m.posterKey, ttl) : null,
    playable: clear, locked: !clear,
  };
}

/** Media a given viewer may see on `ownerId`'s profile (cover first). */
export async function mediaForViewer(deps: Deps, viewerId: string, ownerId: string, opts: { coverOnly?: boolean } = {}): Promise<MediaView[]> {
  const owner = await deps.store.one("profiles", { userId: ownerId });
  if (!owner) return [];
  const isOwner = viewerId === ownerId;
  const grants = isOwner ? { album: true, ids: new Set<string>() } : await grantsFor(deps, ownerId, viewerId);
  let rows = await deps.store.select("media", { ownerUserId: ownerId, moderationStatus: { ne: "removed" } }, { order: ["sortOrder", "asc"] });
  rows = rows.filter((r) => r.moderationStatus !== "rejected" || isOwner);
  if (opts.coverOnly) rows = rows.filter((r) => r.kind === "photo" && r.isPrimary && !r.isPrivateAlbum).slice(0, 1);
  const out: MediaView[] = [];
  for (const r of rows) {
    const v = await viewMedia(deps, r, owner, { isOwner, grants });
    if (v) out.push(v);
  }
  return out;
}

/** Authorised redirect target for GET /api/connections/media/:id (re-checks every time; URLs are never stored). */
export async function authorisedMediaUrl(deps: Deps, viewerId: string, mediaId: string, part: "main" | "poster" = "main") {
  const m = await deps.store.one("media", { id: needUuid(mediaId, "media id") });
  if (!m) return fail(404, "not_found", "Media not found");
  const owner = await deps.store.one("profiles", { userId: m.ownerUserId });
  if (!owner) return fail(404, "not_found", "Media not found");
  if (viewerId !== m.ownerUserId) {
    const viewer = await loadFacts(deps, viewerId);
    if (!viewer || viewer.profile.status !== "active") return fail(403, "not_activated", "Activate Connections first");
    const blocked = (await deps.store.count("blocks", { blockerUserId: viewerId, blockedUserId: m.ownerUserId }))
      + (await deps.store.count("blocks", { blockerUserId: m.ownerUserId, blockedUserId: viewerId }));
    if (blocked > 0 || owner.status !== "active") return fail(404, "not_found", "Media not found");
  }
  const grants = viewerId === m.ownerUserId ? { album: true, ids: new Set<string>() } : await grantsFor(deps, m.ownerUserId, viewerId);
  const view = await viewMedia(deps, m, owner, { isOwner: viewerId === m.ownerUserId, grants });
  const url = part === "poster" ? view?.posterUrl : view?.url;
  if (!view || !url) return fail(404, "not_found", "Media not found");
  return { url, ttlSeconds: LIMITS.signedUrlTtlSeconds };
}
