import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import {
  hasConsent,
  mayDispatch,
  defaultOptIn,
  dispatchBlockReason,
} from "@/lib/communications/consent";
import { normalizePhone } from "@/lib/communications/phone";
import { followersOf, idempotencyKey } from "@/lib/communications/events";
import { isQuietHour } from "@/lib/communications/quiet-hours";
import { sendWhatsAppTemplate, graphApiVersion } from "@/lib/communications/whatsapp-cloud";
import { describeBlast, resolveLiveRoute } from "@/lib/communications/go-live";
import { sendSms, smsStopRequested, providerCostMinor } from "@/lib/communications/sms";
import { sendEmail } from "@/lib/communications/email";
import { orderedTemplateParams, escapeHtml } from "@/lib/communications/templates";
import { requestPhoneVerification } from "@/lib/communications/phone-flow";
import { termiiSignatureValid, sharedSecretValid } from "@/lib/communications/meta-signature";
import { processClaimedMessages } from "@/lib/communications/run-worker";
import {
  failureVisibilityNote,
  retryBackoffMinutes,
  retryTransientEligible,
  transientFailureWillRequeue,
} from "@/lib/communications/retry-policy";
import {
  deliveryTruthFromCounts,
  fanoutQueueResult,
  noteWriteError,
  providerAcceptanceOk,
  tiktokSyncAccepted,
} from "@/lib/communications/write-result";
import { metaSignatureValid } from "@/lib/communications/meta-signature";
import { subscriptionIsComplete } from "@/lib/communications/push";

describe("communications consent", () => {
  it("defaults new marketing consent to false", () => {
    expect(defaultOptIn()).toBe(false);
  });

  it("does not treat one category as permission for another", () => {
    const preferences = [
      { category: "competition_raffle" as const, channel: "whatsapp" as const, optedIn: true },
    ];
    expect(hasConsent(preferences, "competition_raffle", "whatsapp")).toBe(true);
    expect(hasConsent(preferences, "sponsor_marketing", "whatsapp")).toBe(false);
    expect(
      mayDispatch(preferences, "sponsor_marketing", "whatsapp", {
        phoneE164: "+2348012345678",
        phoneVerifiedAt: "2026-12-07T00:00:00Z",
      })
    ).toBe(false);
    expect(
      dispatchBlockReason(preferences, "sponsor_marketing", "whatsapp", {
        phoneE164: "+2348012345678",
        phoneVerifiedAt: "2026-12-07T00:00:00Z",
      })
    ).toBe("consent_missing");
  });

  it("requires a verified phone for WhatsApp and SMS", () => {
    const preferences = [
      { category: "live_alerts" as const, channel: "sms" as const, optedIn: true },
    ];
    expect(
      mayDispatch(preferences, "live_alerts", "sms", { phoneE164: "+2348012345678" })
    ).toBe(false);
    expect(
      dispatchBlockReason(preferences, "live_alerts", "sms", { phoneE164: "+2348012345678" })
    ).toBe("contact_ineligible");
  });

  it("does not treat WhatsApp consent as SMS permission and requires email for email", () => {
    const preferences = [
      { category: "live_alerts" as const, channel: "whatsapp" as const, optedIn: true },
      { category: "live_alerts" as const, channel: "email" as const, optedIn: true },
      { category: "live_alerts" as const, channel: "push" as const, optedIn: true },
    ];
    expect(
      dispatchBlockReason(preferences, "live_alerts", "sms", {
        phoneE164: "+2348012345678",
        phoneVerifiedAt: "2026-12-07T00:00:00Z",
      })
    ).toBe("consent_missing");
    expect(dispatchBlockReason(preferences, "live_alerts", "email", {})).toBe("contact_ineligible");
    expect(
      dispatchBlockReason(preferences, "live_alerts", "email", { email: "a@example.com" })
    ).toBeNull();
    expect(dispatchBlockReason(preferences, "live_alerts", "push", {})).toBeNull();
    expect(dispatchBlockReason(preferences, "live_alerts", "in_app", {})).toBe("consent_missing");
  });
});

describe("communications retry policy", () => {
  it("requeues while attempt_count is under 4, then the next failure is terminal", () => {
    expect(transientFailureWillRequeue({ attemptCount: 0, permanent: false })).toBe(true);
    expect(transientFailureWillRequeue({ attemptCount: 3, permanent: false })).toBe(true);
    expect(transientFailureWillRequeue({ attemptCount: 4, permanent: false })).toBe(false);
    expect(transientFailureWillRequeue({ attemptCount: 1, permanent: true })).toBe(false);
    expect(transientFailureWillRequeue({ attemptCount: 1, alreadyPermanent: true })).toBe(false);
    expect(retryBackoffMinutes(0)).toBe(1);
    expect(retryBackoffMinutes(1)).toBe(2);
    expect(retryBackoffMinutes(3)).toBe(8);
  });

  it("limits admin retry-transient to deferred non-quiet pending rows", () => {
    const now = new Date("2026-12-11T10:00:00Z");
    expect(
      retryTransientEligible({
        status: "pending",
        permanentFailure: false,
        nextAttemptAt: "2026-12-11T10:05:00Z",
        lastError: "temporary",
        now,
      })
    ).toBe(true);
    expect(
      retryTransientEligible({
        status: "pending",
        permanentFailure: false,
        nextAttemptAt: "2026-12-11T10:05:00Z",
        lastError: "deferred for quiet hours",
        now,
      })
    ).toBe(false);
    expect(
      retryTransientEligible({
        status: "failed",
        permanentFailure: true,
        nextAttemptAt: "2026-12-11T10:05:00Z",
        lastError: "permanent",
        now,
      })
    ).toBe(false);
    expect(
      retryTransientEligible({
        status: "pending",
        permanentFailure: false,
        nextAttemptAt: "2026-12-11T09:59:00Z",
        lastError: "temporary",
        now,
      })
    ).toBe(false);
  });

  it("explains terminal failures separately from pending backoff queue", () => {
    expect(failureVisibilityNote({ failed: 2, suppressed: 1, pending: 4 })).toMatch(/terminal/i);
    expect(failureVisibilityNote({ failed: 2, suppressed: 1, pending: 4 })).toMatch(/backoff/i);
    expect(failureVisibilityNote({})).toMatch(/No terminal failed/i);
    expect(failureVisibilityNote({ failed: 0, suppressed: 0, pending: 3 })).toMatch(
      /No terminal failed/
    );
    expect(failureVisibilityNote({ failed: 0, suppressed: 0, pending: 3 })).toMatch(/3 pending/);
    expect(failureVisibilityNote({ failed: 5, suppressed: 0, pending: 0 })).not.toMatch(/pending/);
    expect(deliveryTruthFromCounts({ failed: 2, suppressed: 3, pending: 1 }).terminalFailures).toBe(
      5
    );
  });
});

describe("communications phone and audience", () => {
  it("normalises Nigerian numbers", () => {
    expect(normalizePhone("08012345678")).toBe("+2348012345678");
    expect(normalizePhone("not-a-number")).toBeNull();
  });

  it("limits LIVE alerts to followers of that host", () => {
    const follows = [
      { follower_user_id: "a", target_type: "member", target_id: "host-1" },
      { follower_user_id: "b", target_type: "member", target_id: "host-2" },
    ];
    expect(followersOf(follows, "host-1", "member")).toEqual(["a"]);
    expect(followersOf(follows, "host-1", "affiliate")).toEqual([]);
    expect(idempotencyKey("host_live", "whatsapp", "a", "host-1")).toBe(
      "host_live:host-1:whatsapp:a"
    );
  });
});

describe("communications delivery guards", () => {
  it("treats the late evening as quiet hours", () => {
    expect(isQuietHour(new Date(2026, 11, 7, 23, 30))).toBe(true);
    expect(isQuietHour(new Date(2026, 11, 7, 12, 0))).toBe(false);
  });

  it("does not claim WhatsApp sent when credentials are missing", async () => {
    const result = await sendWhatsAppTemplate(
      { to: "+2348012345678", templateKey: "trc_host_live" },
      { token: "", phoneNumberId: "" },
      fetch
    );
    expect(result.ok).toBe(false);
    expect(result.status).toBe("failed");
    expect(result.error).not.toMatch(/token/i);
  });

  it("rejects an invalid SMS number and recognises STOP", async () => {
    const result = await sendSms({ to: "080", body: "hello" }, { apiKey: "k", senderId: "TRC" }, fetch);
    expect(result.permanent).toBe(true);
    expect(smsStopRequested("STOP please")).toBe(true);
  });

  it("checks the Meta webhook signature", () => {
    const body = '{"ok":true}';
    const secret = "app-secret";
    const header = `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;
    expect(metaSignatureValid(body, header, secret)).toBe(true);
    expect(metaSignatureValid(body, header, "other")).toBe(false);
  });

  it("maps template variables by name and escapes email text", () => {
    expect(orderedTemplateParams("trc_voting_open", { url: "/battles", title: "Final" })).toEqual([
      "Final",
      "/battles",
    ]);
    expect(escapeHtml(`<a href="javascript:alert(1)">`)).not.toContain("<a");
    expect(providerCostMinor("NGN 1.50")).toBe(150);
    expect(providerCostMinor("free")).toBeUndefined();
  });

  it("does not store an OTP when the SMS provider rejects it", async () => {
    let stored = false;
    const result = await requestPhoneVerification({
      userId: "user-1",
      phone: "+2348012345678",
      pepper: "pepper",
      reserve: async () => ({ ok: true, phone_e164: "+2348012345678" }),
      store: async () => {
        stored = true;
        return { stored: true };
      },
      send: async () => ({ ok: false, status: "failed", permanent: true, error: "rejected" }),
    });
    expect(result.ok).toBe(false);
    expect(stored).toBe(false);
  });

  it("rejects invalid provider signatures", () => {
    expect(termiiSignatureValid("{}", "nope", "secret")).toBe(false);
    expect(sharedSecretValid("guess", "secret")).toBe(false);
  });

  it("does not mark an in-app message accepted before the inbox commit", async () => {
    const marks: string[] = [];
    const results = await processClaimedMessages({
      ids: ["m1"],
      preflight: async () => ({ ok: true, channel: "in_app", template_key: "trc_host_live", template_variables: { title: "Live", url: "/live" }, link_url: "/live", event_type: "host_live" }),
      commitInApp: async () => ({ ok: false, reason: "not stored" }),
      mark: async (args) => {
        marks.push(args.status);
      },
      loadPush: async () => null,
      disablePush: async () => undefined,
    });
    expect(results[0]?.status).toBe("not stored");
    expect(marks).toEqual(["failed"]);
  });

  it("sends Africa's Talking as form data and stays unconfigured without a username", async () => {
    const result = await sendSms(
      { to: "+2348012345678", body: "hello" },
      { provider: "africastalking", apiKey: "key", senderId: "TRC" },
      fetch
    );
    expect(result.ok).toBe(false);
    expect(result.permanent).toBe(true);
  });

  it("does not accept an incomplete push subscription", () => {
    expect(subscriptionIsComplete({ endpoint: "https://push.example/1", p256dh: "k", auth: "a" })).toBe(true);
    expect(subscriptionIsComplete({ endpoint: "http://push.example/1", p256dh: "k", auth: "a" })).toBe(false);
  });

  it("does not accept a sent message when the status write fails", async () => {
    const results = await processClaimedMessages({
      ids: ["m2"],
      preflight: async () => ({
        ok: true,
        channel: "sms",
        template_key: "trc_host_live",
        template_variables: { title: "Live", url: "/live" },
        destination: "+2348012345678",
        link_url: "/live",
        event_type: "host_live",
      }),
      commitInApp: async () => ({ ok: true }),
      mark: async () => ({ ok: false, error: "mark failed" }),
      loadPush: async () => null,
      disablePush: async () => undefined,
      sendSms: async () => ({ ok: true, status: "sent", providerMessageId: "p1" }),
    });
    expect(results[0]?.status).toBe("mark_failed");
  });

  it("treats a blocked fanout and a failed write as not queued", () => {
    expect(fanoutQueueResult({ ok: false, blocked: true, reason: "test_mode" }, null)).toEqual({
      ok: false,
      blocked: true,
      reason: "test_mode",
    });
    expect(fanoutQueueResult({ ok: true }, null).ok).toBe(true);
    expect(noteWriteError(null, { message: "insert failed" })).toBe("insert failed");
    expect(tiktokSyncAccepted({ synced: 1, syncedAffiliates: 0, failed: 1 })).toBe(false);
    expect(tiktokSyncAccepted({ synced: 0, syncedAffiliates: 0, failed: 0 })).toBe(true);
  });

  it("does not treat provider HTTP success without a message id as acceptance", () => {
    expect(providerAcceptanceOk({ channel: "sms", ok: true, providerMessageId: "m1" })).toBe(true);
    expect(providerAcceptanceOk({ channel: "sms", ok: true, providerMessageId: "" })).toBe(false);
    expect(providerAcceptanceOk({ channel: "whatsapp", ok: true })).toBe(false);
    expect(providerAcceptanceOk({ channel: "email", ok: true, providerMessageId: "e1" })).toBe(true);
    expect(providerAcceptanceOk({ channel: "push", ok: true })).toBe(true);
    expect(deliveryTruthFromCounts({ sent: 2, delivered: 1, failed: 3, suppressed: 1 })).toEqual({
      pending: 0,
      processing: 0,
      accepted: 2,
      delivered: 1,
      read: 0,
      failed: 3,
      suppressed: 1,
      terminalFailures: 4,
    });
  });

  it("marks provider transient failures as non-permanent and destination gaps as permanent", async () => {
    const marksById = new Map<string, { status: string; permanent?: boolean; error?: string | null }>();
    const results = await processClaimedMessages({
      ids: ["m-transient", "m-missing"],
      preflight: async (id) =>
        id === "m-transient"
          ? {
              ok: true,
              channel: "sms",
              template_key: "trc_host_live",
              template_variables: { title: "Live", url: "/live" },
              destination: "+2348012345678",
              link_url: "/live",
              event_type: "host_live",
            }
          : {
              ok: true,
              channel: "email",
              template_key: "trc_host_live",
              template_variables: { title: "Live", url: "/live" },
              destination: null,
              link_url: "/live",
              event_type: "host_live",
            },
      commitInApp: async () => ({ ok: true }),
      mark: async (args) => {
        marksById.set(args.id, { status: args.status, permanent: args.permanent, error: args.error });
        return { ok: true };
      },
      loadPush: async () => null,
      disablePush: async () => undefined,
      sendSms: async () => ({
        ok: false,
        status: "failed",
        permanent: false,
        error: "SMS provider unreachable",
      }),
    });
    expect(results.map((r) => r.status)).toEqual(["failed", "failed"]);
    expect(marksById.get("m-transient")).toEqual({
      status: "failed",
      permanent: false,
      error: "SMS provider unreachable",
    });
    expect(marksById.get("m-missing")).toEqual({
      status: "failed",
      permanent: true,
      error: "missing destination",
    });
  });

  it("sends email through the configured Resend sender and records the provider id", async () => {
    let requestedUrl = "";
    let requestInit: RequestInit | undefined;
    const result = await sendEmail(
      { to: "member@example.com", subject: "Raffle result", html: "<p>You won</p>" },
      { apiKey: "re_test", from: "The Remnant Clan <notifications@example.com>" },
      async (input, init) => {
        requestedUrl = String(input);
        requestInit = init;
        return new Response(JSON.stringify({ id: "re_email_123" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }
    );
    expect(requestedUrl).toBe("https://api.resend.com/emails");
    expect(requestInit?.method).toBe("POST");
    expect((requestInit?.headers as Record<string, string>).Authorization).toBe("Bearer re_test");
    expect(JSON.parse(String(requestInit?.body))).toMatchObject({
      from: "The Remnant Clan <notifications@example.com>",
      to: ["member@example.com"],
      subject: "Raffle result",
    });
    expect(result.ok).toBe(true);
    expect(result.providerMessageId).toBe("re_email_123");
  });

  it("fails closed when the Resend sender address is missing", async () => {
    const result = await sendEmail(
      { to: "member@example.com", subject: "Raffle result", html: "<p>You won</p>" },
      { apiKey: "re_test", from: "" },
      async () => {
        throw new Error("fetch must not run without a verified sender");
      }
    );
    expect(result.ok).toBe(false);
    expect(result.permanent).toBe(true);
    expect(result.error).toMatch(/verified sender/i);
  });

  it("does not mark Resend email sent without a provider message id", async () => {
    const result = await sendEmail(
      { to: "member@example.com", subject: "Live", html: "<p>hi</p>" },
      { apiKey: "re_test", from: "The Remnant Clan <live@theremnantclan.com>" },
      async () =>
        new Response(JSON.stringify({}), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
    );
    expect(result.ok).toBe(false);
    expect(result.permanent).toBe(false);
    expect(result.error).toMatch(/did not accept/i);
  });

  it("does not mark Termii SMS sent without a provider message id", async () => {
    const result = await sendSms(
      { to: "+2348012345678", body: "hello" },
      { provider: "termii", apiKey: "k", senderId: "TRC" },
      async () =>
        new Response(JSON.stringify({ code: "ok", message: "Successfully Sent" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        })
    );
    expect(result.ok).toBe(false);
    expect(result.error).toMatch(/did not accept/i);
  });

  it("sends Termii SMS through the account-specific HTTPS base URL", async () => {
    let requestedUrl = "";
    const result = await sendSms(
      { to: "+2348012345678", body: "Your TRC code is 123456", channel: "dnd" },
      {
        provider: "termii",
        apiKey: "test-key",
        senderId: "TRC",
        baseUrl: "https://account-region.termii.example",
      },
      async (url) => {
        requestedUrl = String(url);
        return new Response(JSON.stringify({
          message_id: "termii-message-123",
          code: "ok",
          message: "Successfully Sent",
        }), { status: 200, headers: { "Content-Type": "application/json" } });
      },
    );
    expect(requestedUrl).toBe("https://account-region.termii.example/api/sms/send");
    expect(result).toMatchObject({ ok: true, providerMessageId: "termii-message-123" });
  });

  it("refuses insecure or malformed Termii base URLs before sending", async () => {
    let called = false;
    const result = await sendSms(
      { to: "+2348012345678", body: "hello" },
      { provider: "termii", apiKey: "test-key", senderId: "TRC", baseUrl: "http://not-secure.example" },
      async () => {
        called = true;
        return new Response("{}", { status: 200 });
      },
    );
    expect(called).toBe(false);
    expect(result).toMatchObject({ ok: false, permanent: true });
    expect(result.error).toMatch(/HTTPS origin/i);
  });

  it("refuses to mark an external channel sent when the adapter omits the provider id", async () => {
    const marks: { status: string; providerMessageId?: string | null }[] = [];
    const results = await processClaimedMessages({
      ids: ["m-no-id"],
      preflight: async () => ({
        ok: true,
        channel: "whatsapp",
        template_key: "trc_host_live",
        template_variables: { title: "Live", url: "/live" },
        destination: "+2348012345678",
        link_url: "/live",
        event_type: "host_live",
      }),
      commitInApp: async () => ({ ok: true }),
      mark: async (args) => {
        marks.push({ status: args.status, providerMessageId: args.providerMessageId });
        return { ok: true };
      },
      loadPush: async () => null,
      disablePush: async () => undefined,
      sendWhatsApp: async () => ({ ok: true, status: "sent" }),
    });
    expect(results[0]?.status).toBe("failed");
    expect(marks).toEqual([{ status: "failed", providerMessageId: null }]);
  });

  it("surfaces mark_failed when in-app storage fails and the failure write is refused", async () => {
    const results = await processClaimedMessages({
      ids: ["m-inapp-mark"],
      preflight: async () => ({
        ok: true,
        channel: "in_app",
        event_type: "host_live",
        recipient_user_id: "u1",
      }),
      commitInApp: async () => ({ ok: false, reason: "not stored" }),
      mark: async () => ({ ok: false, error: "mark refused" }),
      loadPush: async () => null,
      disablePush: async () => undefined,
    });
    expect(results[0]?.status).toBe("mark_failed");
  });

  it("rejects incomplete push endpoints before calling the push adapter", async () => {
    const sent: string[] = [];
    const results = await processClaimedMessages({
      ids: ["m-push-http"],
      preflight: async () => ({
        ok: true,
        channel: "push",
        template_key: "trc_host_live",
        template_variables: { title: "Live", url: "/live" },
        recipient_user_id: "u-push",
        link_url: "/live",
        event_type: "host_live",
      }),
      commitInApp: async () => ({ ok: true }),
      mark: async () => ({ ok: true }),
      loadPush: async () => [{ endpoint: "http://insecure.example/1", p256dh: "k", auth: "a" }],
      disablePush: async () => undefined,
      sendWebPush: async ({ subscription }) => {
        sent.push(subscription.endpoint);
        return { ok: true, status: "sent", providerMessageId: "201" };
      },
    });
    expect(sent).toEqual([]);
    expect(results[0]?.status).toBe("failed");
  });

  it("uses Graph API v27 unless a valid version is configured", () => {
    expect(graphApiVersion(undefined)).toBe("v27.0");
    expect(graphApiVersion("v25.0")).toBe("v25.0");
    expect(() => graphApiVersion("latest")).toThrow(/invalid Graph API version/);
  });

  it("routes a platform LIVE alert to the official profile", () => {
    const official = "11111111-1111-4111-8111-111111111111";
    expect(resolveLiveRoute({ officialPlatformId: official })).toEqual({
      ok: true,
      eventType: "platform_live",
      contextId: official,
    });
    expect(
      resolveLiveRoute({
        scope: "platform",
        officialPlatformId: official,
        hostId: "22222222-2222-4222-8222-222222222222",
      })
    ).toMatchObject({ ok: true, contextId: official });
    const missing = resolveLiveRoute({ officialPlatformId: null });
    expect(missing.ok).toBe(false);
    expect(describeBlast({ ok: true, queued: true, sent: false, fanout: { considered: 4, pending: 2 } }).title).toBe(
      "Queued for dispatch"
    );
  });

  it("delivers multi-device Web Push and disables only expired endpoints", async () => {
    const disabled: string[] = [];
    const sentEndpoints: string[] = [];
    const marks: string[] = [];

    const results = await processClaimedMessages({
      ids: ["m-push-multi"],
      preflight: async () => ({
        ok: true,
        channel: "push",
        template_key: "trc_host_live",
        template_variables: { title: "Live Now", url: "/live" },
        recipient_user_id: "user-multi-1",
        link_url: "/live",
        event_type: "host_live",
      }),
      commitInApp: async () => ({ ok: true }),
      mark: async (args) => {
        marks.push(args.status);
        return { ok: true };
      },
      loadPush: async () => [
        { endpoint: "https://push.example/expired", p256dh: "k1", auth: "a1" },
        { endpoint: "https://push.example/active", p256dh: "k2", auth: "a2" },
      ],
      disablePush: async (endpoint) => {
        disabled.push(endpoint);
      },
      sendWebPush: async ({ subscription }) => {
        if (subscription.endpoint.endsWith("/expired")) {
          return {
            ok: false,
            status: "failed",
            permanent: true,
            disableSubscription: true,
            error: "push endpoint 410",
          };
        }
        sentEndpoints.push(subscription.endpoint);
        return { ok: true, status: "sent", providerMessageId: "201" };
      },
    });

    expect(disabled).toEqual(["https://push.example/expired"]);
    expect(sentEndpoints).toEqual(["https://push.example/active"]);
    expect(marks).toEqual(["sent"]);
    expect(results).toEqual([{ id: "m-push-multi", status: "accepted" }]);
  });

  it("processes >10 claimed messages concurrently while preserving input ID order", async () => {
    const ids = Array.from({ length: 14 }, (_, i) => `msg-${i + 1}`);
    const results = await processClaimedMessages({
      ids,
      preflight: async (id) => ({
        ok: true,
        channel: "in_app",
        event_type: "host_live",
        recipient_user_id: `u-${id}`,
      }),
      commitInApp: async (id) => ({ ok: id !== "msg-12", reason: id === "msg-12" ? "duplicate" : undefined }),
      mark: async () => ({ ok: true }),
      loadPush: async () => null,
      disablePush: async () => undefined,
    });

    expect(results.map((r) => r.id)).toEqual(ids);
    expect(results[11]).toEqual({ id: "msg-12", status: "duplicate" });
    expect(results.filter((r) => r.status === "accepted")).toHaveLength(13);
  });
});
