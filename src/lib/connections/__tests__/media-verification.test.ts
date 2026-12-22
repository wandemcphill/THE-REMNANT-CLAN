import { createHmac } from "node:crypto";
import { beforeEach, describe, expect, it } from "vitest";
import { moderateMedia, uploadPhoto, uploadVideo } from "../services/media";
import {
  canonicalJson,
  getPlatformIdentityStatus,
  handleDiditWebhook,
  recordPlatformIdentityDecision,
  startVerification,
  verifyDiditSignature,
  VERIFICATION_VALID_DAYS,
} from "../services/verification";
import { DAY, JPEG, makeWorld, MP4, uid, type World } from "../testing/harness";

let w: World;
beforeEach(async () => { w = await makeWorld(); });
const staff = { id: "00000000-0000-4000-8000-0000000000aa", role: "clan_admin" };

async function approvedPhoto(owner: string, album = false) {
  const m = await uploadPhoto(w.deps, owner, { bytes: JPEG, isPrivateAlbum: album });
  await moderateMedia(w.deps, staff, m.id, "approved", "ok");
  return m;
}
const urlsFor = async (viewer: string, owner: string) => ((await w.ok(viewer, "GET", `profiles/${owner}`, undefined, { pillar: "love" })).card.media as Array<{ url: string | null; variant: string; locked: boolean; posterUrl: string | null }>);

describe("Server-side media privacy", () => {
  it("sniffs content, caps size and count, and keeps the original in a private key space", async () => {
    const a = await w.member(1);
    await expect(uploadPhoto(w.deps, a, { bytes: new Uint8Array(40) })).rejects.toMatchObject({ status: 415 });
    await expect(uploadPhoto(w.deps, a, { bytes: new Uint8Array(11 * 1024 * 1024).fill(0xff) })).rejects.toMatchObject({ status: 413 });
    for (let k = 0; k < 10; k++) await uploadPhoto(w.deps, a, { bytes: JPEG });
    await expect(uploadPhoto(w.deps, a, { bytes: JPEG })).rejects.toMatchObject({ code: "media_cap" });
    const row = w.store.all("media")[0];
    expect(row.originalKey.startsWith("originals/")).toBe(true);
    expect(row.displayKey).toMatch(/^derived\//);
  });

  it("hides unapproved media from everyone but its owner", async () => {
    const a = await w.member(1); const b = await w.member(2);
    await uploadPhoto(w.deps, a, { bytes: JPEG });
    expect(await urlsFor(b, a)).toHaveLength(0);
    const mine = await w.ok(a, "GET", "me/media");
    expect(mine.items[0]).toMatchObject({ variant: "display", moderationStatus: "pending" });
  });

  it.each([
    ["normal", "display"],
    ["face_blurred", "blurred"],
    ["silhouette", "silhouette"],
  ])("photoMode %s delivers the %s derivative and never the original", async (mode, variant) => {
    const a = await w.member(1, { photoMode: mode }); const b = await w.member(2);
    await approvedPhoto(a);
    const [m] = await urlsFor(b, a);
    expect(m.variant).toBe(variant);
    expect(m.url).toContain(`/${variant}.jpg`);
    expect(JSON.stringify(await w.ok(b, "GET", "discover", undefined, { pillar: "love" }))).not.toContain("originals/");
    expect(m.url).toContain("ttl=120"); // short-lived signed URL
  });

  it("silhouettes are generic placeholders derived from nothing in the member's pixels", async () => {
    const a = await w.member(1); const b = await w.member(2);
    await uploadPhoto(w.deps, a, { bytes: JPEG });
    await uploadPhoto(w.deps, b, { bytes: new Uint8Array([...JPEG, 9, 9, 9, 9]) });
    const [ra, rb] = w.store.all("media");
    expect(w.blobs.get(ra.silhouetteKey!)).toEqual(w.blobs.get(rb.silhouetteKey!));
    expect(w.blobs.get(ra.blurredKey!)).not.toEqual(w.blobs.get(ra.displayKey!));
  });

  it("reveals only to someone you are connected with, per grant, and revokes cleanly", async () => {
    const a = await w.member(1, { photoMode: "face_blurred" }); const b = await w.member(2);
    await approvedPhoto(a);
    expect((await w.api(a, "POST", "photo-access", { granteeId: b, scope: "private_album" })).body.code).toBe("no_match");
    await w.store.ensureMatch(a, b, "love", "love_like", null);
    expect((await urlsFor(b, a))[0].variant).toBe("blurred");
    await w.ok(a, "POST", "photo-access", { granteeId: b, scope: "private_album" });
    expect((await urlsFor(b, a))[0].variant).toBe("display");
    await w.ok(a, "DELETE", `photo-access/${b}`);
    expect((await urlsFor(b, a))[0].variant).toBe("blurred");
  });

  it("locks the private album, grants single images, and unmatch/block revoke grants", async () => {
    const a = await w.member(1, { photoMode: "face_blurred" }); const b = await w.member(2);
    const pub = await approvedPhoto(a); const priv = await approvedPhoto(a, true);
    const matchId = await w.store.ensureMatch(a, b, "love", "love_like", null);
    let media = await urlsFor(b, a);
    expect(media.find((m) => m.locked)).toBeTruthy();
    expect(media.find((m) => m.locked)!.url).toBeNull();
    await w.ok(a, "POST", "photo-access", { granteeId: b, scope: "single_image", mediaIds: [priv.id] });
    media = await urlsFor(b, a);
    expect(media.every((m) => !m.locked)).toBe(true);
    expect(media.find((m) => m.variant === "blurred")).toBeTruthy(); // the public photo is still blurred
    await w.ok(a, "POST", `matches/${matchId}/unmatch`);
    expect(w.store.all("photoPermissions").every((p) => p.revokedAt != null)).toBe(true);
    void pub;
    expect((await w.api(a, "POST", "photo-access", { granteeId: b, scope: "single_image", mediaIds: [pub.id] })).body.code).toBe("no_match");
  });

  it("re-authorises signed-URL requests (blocked or removed media returns 404)", async () => {
    const a = await w.member(1); const b = await w.member(2);
    const m = await approvedPhoto(a);
    expect((await w.api(b, "GET", `media/${m.id}/url`)).status).toBe(200);
    await w.ok(a, "POST", "blocks", { targetId: b });
    expect((await w.api(b, "GET", `media/${m.id}/url`)).status).toBe(404);
    await w.ok(a, "DELETE", `media/${m.id}`);
    expect(w.blobs.size).toBe(0); // originals and derivatives deleted
  });

  it("serves only a server-blurred poster for videos unless the viewer may see the clear person", async () => {
    const a = await w.member(1, { photoMode: "face_blurred" }); const b = await w.member(2);
    const v = await uploadVideo(w.deps, a, { bytes: MP4, poster: JPEG, durationSeconds: 20, isIntro: true });
    await moderateMedia(w.deps, staff, v.id, "approved", "ok");
    const intro = async () => (await w.ok(b, "GET", `profiles/${a}`, undefined, { pillar: "love" })).card.introVideo as { variant: string; url: string | null; posterUrl: string | null; playable: boolean };
    const m = await intro();
    expect(m).toMatchObject({ variant: "poster", url: null, playable: false });
    expect(m.posterUrl).toContain("poster-blurred.jpg");
    expect(JSON.stringify(m)).not.toContain("originals/");
    expect((await w.api(b, "GET", `media/${v.id}/url`)).status).toBe(404); // the clear file is not obtainable
    await w.store.ensureMatch(a, b, "love", "love_like", null);
    await w.ok(a, "POST", "photo-access", { granteeId: b, scope: "private_album" });
    expect(await intro()).toMatchObject({ variant: "display", playable: true });
  });

  it("enforces video duration (intro <= 30s, others <= 60s), one intro, and a poster frame", async () => {
    const a = await w.member(1);
    await expect(uploadVideo(w.deps, a, { bytes: MP4, poster: JPEG, durationSeconds: 31, isIntro: true })).rejects.toMatchObject({ code: "invalid_duration" });
    await expect(uploadVideo(w.deps, a, { bytes: MP4, poster: JPEG, durationSeconds: 61 })).rejects.toMatchObject({ code: "invalid_duration" });
    await expect(uploadVideo(w.deps, a, { bytes: MP4, poster: new Uint8Array(30), durationSeconds: 10 })).rejects.toMatchObject({ status: 415 });
    await uploadVideo(w.deps, a, { bytes: MP4, poster: JPEG, durationSeconds: 25, isIntro: true });
    await expect(uploadVideo(w.deps, a, { bytes: MP4, poster: JPEG, durationSeconds: 25, isIntro: true })).rejects.toMatchObject({ code: "intro_exists" });
  });

  it("only staff moderate media, a rejection needs a reason, rejected media disappears, all audited", async () => {
    const a = await w.member(1); const b = await w.member(2);
    const m = await uploadPhoto(w.deps, a, { bytes: JPEG });
    expect((await w.api(b, "POST", `admin/media/${m.id}/moderate`, { decision: "approved" })).status).toBe(403);
    expect((await w.api(uuidStaff(), "POST", `admin/media/${m.id}/moderate`, { decision: "rejected" }, { staff: true })).status).toBe(400);
    expect((await w.api(uuidStaff(), "POST", `admin/media/${m.id}/moderate`, { decision: "rejected", reason: "nudity" }, { staff: true })).status).toBe(200);
    expect(await urlsFor(b, a)).toHaveLength(0);
    expect(w.store.all("audit").some((x) => x.action === "media_rejected")).toBe(true);
    const q = await w.api(uuidStaff(), "GET", "admin/media", {}, { staff: true });
    expect(q.status).toBe(200);
    expect(q.body.items).toHaveLength(0); // nothing pending any more
  });
});

const uuidStaff = () => staff.id;

describe("Verification (Didit + manual fallback)", () => {
  const SECRET = "whsec_test_secret";
  const nowSec = () => Math.floor(w.clock.t / 1000);
  const body = (sessionId: string, status: string, userId: string) => JSON.stringify({ session_id: sessionId, status, vendor_data: userId, created_at: nowSec() });
  const signed = (raw: string, ts = nowSec()) => ({ signatureV2: createHmac("sha256", SECRET).update(canonicalJson(JSON.parse(raw))).digest("hex"), timestamp: String(ts) });
  const sessionOf = async (userId: string) => { await w.ok(userId, "POST", "verification/start"); return w.store.all("verifications").find((v) => v.userId === userId)!.providerSessionId!; };

  it("never starts (or simulates) verification without provider credentials", async () => {
    const a = await w.member(1);
    w.didit.on = false;
    const r = await w.api(a, "POST", "verification/start");
    expect(r.status).toBe(503);
    expect(w.store.all("verifications")).toHaveLength(0);
    expect((await w.ok(a, "GET", "me")).verified).toBe(false);
  });

  it("marks a member verified only after a correctly signed approval webhook", async () => {
    const a = await w.member(1);
    const sid = await sessionOf(a);
    expect((await w.ok(a, "GET", "me")).verified).toBe(false); // starting is not verifying
    const raw = body(sid, "Approved", a);
    const r = await handleDiditWebhook(w.deps, raw, signed(raw), SECRET);
    expect(r.status).toBe(200);
    expect((await w.ok(a, "GET", "me")).verified).toBe(true);
    const rec = w.store.all("verifications")[0];
    expect(rec.expiresAt! - rec.verifiedAt!).toBe(VERIFICATION_VALID_DAYS * DAY);
  });

  it("rejects bad signatures, stale/future timestamps and missing credentials without changing state", async () => {
    const a = await w.member(1);
    const sid = await sessionOf(a);
    const raw = body(sid, "Approved", a);
    expect((await handleDiditWebhook(w.deps, raw, { signatureV2: "deadbeef", timestamp: String(nowSec()) }, SECRET)).status).toBe(401);
    expect((await handleDiditWebhook(w.deps, raw, signed(raw, nowSec() - 3600), SECRET)).status).toBe(401);
    expect((await handleDiditWebhook(w.deps, raw, signed(raw, nowSec() + 3600), SECRET)).status).toBe(401);
    expect((await handleDiditWebhook(w.deps, raw, signed(raw), "")).status).toBe(503);
    expect((await handleDiditWebhook(w.deps, "not json", signed(raw), SECRET)).status).toBe(401);
    expect(w.store.all("verifications")[0].status).toBe("pending");
    expect(w.store.all("webhookEvents")).toHaveLength(0);
  });

  it("accepts the raw-body signature too, and is idempotent for replays of the same delivery", async () => {
    const a = await w.member(1);
    const sid = await sessionOf(a);
    const raw = body(sid, "Approved", a);
    const sigRaw = { signature: createHmac("sha256", SECRET).update(raw).digest("hex"), timestamp: String(nowSec()) };
    expect((await handleDiditWebhook(w.deps, raw, sigRaw, SECRET)).status).toBe(200);
    const notes = w.noticesFor(a).length;
    const replay = await handleDiditWebhook(w.deps, raw, signed(raw), SECRET);
    expect(replay.body).toMatchObject({ duplicate: true });
    expect(w.noticesFor(a).length).toBe(notes);
    expect(w.store.all("webhookEvents")).toHaveLength(1);
  });

  it("ignores unknown sessions and sessions whose vendor_data names someone else", async () => {
    const a = await w.member(1); const b = await w.member(2);
    const sid = await sessionOf(a);
    const unknown = body("sess-unknown", "Approved", a);
    expect((await handleDiditWebhook(w.deps, unknown, signed(unknown), SECRET)).status).toBe(202);
    const spoof = body(sid, "Approved", b);
    expect((await handleDiditWebhook(w.deps, spoof, signed(spoof), SECRET)).status).toBe(202);
    expect((await w.ok(a, "GET", "me")).verified).toBe(false);
    expect((await w.ok(b, "GET", "me")).verified).toBe(false);
  });

  it("reconciles legitimate Didit post-decision transitions and rejects stale approvals", async () => {
    const a = await w.member(1);
    const sid = await sessionOf(a);
    const declined = body(sid, "Declined", a);
    await handleDiditWebhook(w.deps, declined, signed(declined), SECRET);
    expect(w.store.all("verifications")[0].status).toBe("rejected");

    let authoritativeStatus = "Declined";
    if (w.deps.didit) {
      w.deps.didit.getDecision = async (sessionId) => ({
        sessionId,
        status: authoritativeStatus,
        vendorData: a,
        decisionReason: null,
      });
    }

    // A delayed older Approved delivery must not override Didit's current Declined decision.
    const staleApproval = body(sid, "Approved", a);
    const staleResult = await handleDiditWebhook(w.deps, staleApproval, signed(staleApproval), SECRET);
    expect(staleResult.body).toMatchObject({ status: "rejected" });
    expect(w.store.all("verifications")[0].status).toBe("rejected");

    // A reviewer can legitimately reopen the same session for resubmission.
    authoritativeStatus = "Resubmitted";
    const resubmitted = body(sid, "Resubmitted", a);
    const resubmittedResult = await handleDiditWebhook(w.deps, resubmitted, signed(resubmitted), SECRET);
    expect(resubmittedResult.body).toMatchObject({ status: "pending" });
    expect(w.store.all("verifications")[0].status).toBe("pending");

    // Once the new attempt is approved, the account is verified again.
    const approved = JSON.stringify({ session_id: sid, status: "Approved", vendor_data: a, event_id: "approved-after-resubmission", created_at: nowSec() + 1 });
    const approvedResult = await handleDiditWebhook(w.deps, approved, signed(approved), SECRET);
    expect(approvedResult.body).toMatchObject({ status: "verified" });
    expect((await w.ok(a, "GET", "me")).verified).toBe(true);

    // Kyc Expired is a valid post-approval transition and must revoke the current verified state.
    authoritativeStatus = "Kyc Expired";
    const expired = body(sid, "Kyc Expired", a);
    const expiredResult = await handleDiditWebhook(w.deps, expired, signed(expired), SECRET);
    expect(expiredResult.body).toMatchObject({ status: "expired" });
    expect((await w.ok(a, "GET", "me")).verified).toBe(false);

    const b = await w.member(2);
    const sidB = await sessionOf(b);
    const abandoned = body(sidB, "Abandoned", b);
    await handleDiditWebhook(w.deps, abandoned, signed(abandoned), SECRET);
    expect((await w.ok(b, "GET", "me")).verified).toBe(false);
  });

  it("accepts the previous V3 signature only when the previous webhook secret is configured", async () => {
    const a = await w.member(1);
    const sid = await sessionOf(a);
    const raw = body(sid, "Approved", a);
    const previousSecret = "whsec_previous_test_secret";
    const previousSignature = createHmac("sha256", previousSecret)
      .update(canonicalJson(JSON.parse(raw)))
      .digest("hex");
    const headers = {
      signatureV2Previous: previousSignature,
      timestamp: String(nowSec()),
    };
    expect(verifyDiditSignature(raw, headers, SECRET, w.clock.t, previousSecret)).toEqual({ ok: true });
    expect(verifyDiditSignature(raw, headers, SECRET, w.clock.t)).toMatchObject({ ok: false, reason: "bad_signature" });
  });

  it("shares one pending Didit session across Trader and Ajo without requiring a Connections profile", async () => {
    const userId = uid(91);
    w.store.seedAccount(userId, "shared-identity-member");

    const trader = await startVerification(
      w.deps,
      userId,
      "https://trc.test/traders/apply?verification=complete",
      "trader",
    );
    const ajo = await startVerification(
      w.deps,
      userId,
      "https://trc.test/ajo?verification=complete",
      "ajo",
    );

    expect(trader.sessionId).toBe(ajo.sessionId);
    expect(ajo.reused).toBe(true);
    expect(w.didit.sessions).toBe(1);
    expect(w.store.all("verifications")).toHaveLength(1);
    expect(w.store.all("verifications")[0]).toMatchObject({
      provider: "didit",
      sourceContext: "trader",
      providerSessionUrl: trader.url,
      status: "pending",
    });
  });

  it("uses one platform identity status and lets a later audited admin decision supersede an earlier one", async () => {
    const userId = uid(92);
    w.store.seedAccount(userId, "manual-identity-member");

    await recordPlatformIdentityDecision(
      w.deps,
      staff,
      userId,
      "verified",
      "Original identity document and live face match reviewed by TRC admin.",
      "ajo",
    );
    expect(await getPlatformIdentityStatus(w.deps, userId)).toMatchObject({
      verified: true,
      status: "verified",
      provider: "manual",
      sourceContext: "ajo",
    });

    // Simulate a later decision with a distinct persisted creation timestamp.
    w.advance(1);
    await recordPlatformIdentityDecision(
      w.deps,
      staff,
      userId,
      "rejected",
      "Identity details did not match the supporting evidence.",
      "trader",
    );
    expect(await getPlatformIdentityStatus(w.deps, userId)).toMatchObject({
      verified: false,
      status: "rejected",
      provider: "manual",
      sourceContext: "trader",
    });
    expect(w.store.all("audit").filter((r) => r.action.startsWith("platform_identity_"))).toHaveLength(2);
  });

  it("reports an expired shared identity as expired rather than verified", async () => {
    const userId = uid(94);
    w.store.seedAccount(userId, "expired-identity-member");

    await recordPlatformIdentityDecision(
      w.deps,
      staff,
      userId,
      "verified",
      "Identity document and liveness evidence reviewed by TRC admin.",
      "connections",
    );
    expect(await getPlatformIdentityStatus(w.deps, userId)).toMatchObject({
      status: "verified",
      verified: true,
    });

    w.advance((VERIFICATION_VALID_DAYS + 1) * DAY);
    expect(await getPlatformIdentityStatus(w.deps, userId)).toMatchObject({
      status: "expired",
      verified: false,
    });
  });

  it("requires an independent admin reason and prevents self-verification", async () => {
    const userId = uid(93);
    w.store.seedAccount(userId, "self-review-member");
    await expect(
      recordPlatformIdentityDecision(w.deps, staff, userId, "verified", "", "connections"),
    ).rejects.toMatchObject({ code: "reason_required" });
    await expect(
      recordPlatformIdentityDecision(w.deps, { id: userId, role: "clan_admin" }, userId, "verified", "self", "connections"),
    ).rejects.toMatchObject({ code: "self_verification_forbidden" });
    expect(w.store.all("verifications")).toHaveLength(0);
  });

  it("verification expires after a year", async () => {
    const a = await w.member(1);
    const sid = await sessionOf(a);
    const raw = body(sid, "Approved", a);
    await handleDiditWebhook(w.deps, raw, signed(raw), SECRET);
    w.advance((VERIFICATION_VALID_DAYS + 1) * DAY);
    expect((await w.ok(a, "GET", "me")).verified).toBe(false);
  });

  it("manual review: needs a reviewer and a reason, one open request at a time, audited", async () => {
    const a = await w.member(1);
    expect((await w.api(a, "POST", "verification/manual", { note: "My phone camera is broken" })).status).toBe(200);
    expect((await w.api(a, "POST", "verification/manual", { note: "again please" })).body.code).toBe("already_pending");
    expect((await w.api(a, "GET", "admin/verification")).status).toBe(403);
    const queue = await w.api(staff.id, "GET", "admin/verification", {}, { staff: true });
    expect(queue.body.items).toHaveLength(1);
    const id = w.store.all("verifications")[0].id;
    const asStaff = (b: Record<string, unknown>) => w.api(staff.id, "POST", `admin/verification/${id}/decide`, b, { staff: true });
    expect((await asStaff({ decision: "verified", reason: "" })).status).toBe(400);
    expect((await asStaff({ decision: "verified", reason: "Checked government ID in person" })).status).toBe(200);
    expect((await w.ok(a, "GET", "me")).verified).toBe(true);
    expect(w.store.all("verifications")[0]).toMatchObject({ reviewerId: staff.id });
    expect(w.store.all("audit").some((x) => x.action.startsWith("verification_"))).toBe(true);
  });

  it("does not roll an in-review decision back when an older in-progress webhook arrives later", async () => {
    const a = await w.member(1);
    const sid = await sessionOf(a);
    const inReview = body(sid, "In Review", a);
    const accepted = await handleDiditWebhook(w.deps, inReview, signed(inReview), SECRET);
    expect(accepted.body).toMatchObject({ status: "manual_review" });

    let decisionReads = 0;
    if (!w.deps.didit) throw new Error("Didit test provider is unavailable");
    w.deps.didit.getDecision = async (sessionId) => {
      decisionReads += 1;
      return { sessionId, status: "In Review", vendorData: a, decisionReason: "Needs manual review" };
    };

    // Didit may deliver the older In Progress event after the newer In Review event.
    const delayed = body(sid, "In Progress", a);
    const reconciled = await handleDiditWebhook(w.deps, delayed, signed(delayed), SECRET);
    expect(reconciled.body).toMatchObject({ status: "manual_review" });
    expect(decisionReads).toBe(1);
    expect(w.store.all("verifications")[0].status).toBe("manual_review");
  });

  it("uses the signed V3 webhook payload without blocking on a second provider API request", async () => {
    const a = await w.member(1);
    const sid = await sessionOf(a);
    let decisionReads = 0;
    if (w.deps.didit) {
      w.deps.didit.getDecision = async () => {
        decisionReads += 1;
        throw new Error("Webhook handling must not synchronously fetch a decision.");
      };
    }
    const raw = body(sid, "Approved", a);
    const result = await handleDiditWebhook(w.deps, raw, signed(raw), SECRET);
    expect(result.status).toBe(200);
    expect(decisionReads).toBe(0);
    expect((await w.ok(a, "GET", "me")).verified).toBe(true);
  });

  it("callback refresh without a valid provider decision never approves the account", async () => {
    const a = await w.member(1);
    await sessionOf(a);
    const refreshed = await w.ok(a, "POST", "verification/refresh");
    expect(refreshed).toMatchObject({ status: "pending", verified: false });
    expect((await w.ok(a, "GET", "me")).verified).toBe(false);
  });

  it("deduplicates webhooks sharing the same provider event_id", async () => {
    const a = await w.member(1);
    const sid = await sessionOf(a);
    const raw1 = JSON.stringify({ event_id: "evt_123", session_id: sid, status: "Approved", vendor_data: a, created_at: 1 });
    const raw2 = JSON.stringify({ event_id: "evt_123", session_id: sid, status: "Approved", vendor_data: a, created_at: 2 });
    expect((await handleDiditWebhook(w.deps, raw1, signed(raw1), SECRET)).body).toMatchObject({ ok: true, status: "verified" });
    expect((await handleDiditWebhook(w.deps, raw2, signed(raw2), SECRET)).body).toMatchObject({ ok: true, duplicate: true });
    expect(w.store.all("webhookEvents")).toHaveLength(1);
  });
});
