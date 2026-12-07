import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { hasConsent, mayDispatch, defaultOptIn } from "@/lib/communications/consent";
import { normalizePhone } from "@/lib/communications/phone";
import { followersOf, idempotencyKey } from "@/lib/communications/events";
import { isQuietHour } from "@/lib/communications/quiet-hours";
import { sendWhatsAppTemplate } from "@/lib/communications/whatsapp-cloud";
import { sendSms, smsStopRequested } from "@/lib/communications/sms";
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
  });

  it("requires a verified phone for WhatsApp and SMS", () => {
    const preferences = [
      { category: "live_alerts" as const, channel: "sms" as const, optedIn: true },
    ];
    expect(
      mayDispatch(preferences, "live_alerts", "sms", { phoneE164: "+2348012345678" })
    ).toBe(false);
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
    expect(followersOf(follows, "host-1")).toEqual(["a"]);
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

  it("does not accept an incomplete push subscription", () => {
    expect(subscriptionIsComplete({ endpoint: "https://push.example/1", p256dh: "k", auth: "a" })).toBe(true);
    expect(subscriptionIsComplete({ endpoint: "http://push.example/1", p256dh: "k", auth: "a" })).toBe(false);
  });
});
