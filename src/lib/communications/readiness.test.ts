import { describe, expect, it } from "vitest";
import { readCommsProviderReadiness } from "@/lib/communications/readiness";

describe("communications provider readiness", () => {
  it("recognises the environment names used by the production adapters", () => {
    const readiness = readCommsProviderReadiness({
      NEXT_PUBLIC_SUPABASE_URL: "https://example.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY: "server-key",
      TRC_COMM_WORKER_SECRET: "worker-secret",
      TRC_OTP_PEPPER: "otp-pepper",
      TRC_SMS_PROVIDER: "termii",
      TRC_SMS_API_KEY: "sms-key",
      TRC_SMS_SENDER_ID: "TRC",
      RESEND_API_KEY: "resend-key",
      TRC_FROM_EMAIL: "TRC <notifications@example.com>",
      WEB_PUSH_VAPID_PUBLIC_KEY: "public-key",
      WEB_PUSH_VAPID_PRIVATE_KEY: "private-key",
      WEB_PUSH_VAPID_SUBJECT: "mailto:notifications@example.com",
      NEXT_PUBLIC_WEB_PUSH_VAPID_PUBLIC_KEY: "public-key",
      META_WHATSAPP_TOKEN: "meta-token",
      META_WHATSAPP_PHONE_NUMBER_ID: "phone-number-id",
    });

    expect(readiness.serviceRoleConfigured).toBe(true);
    expect(readiness.workerSecretConfigured).toBe(true);
    expect(readiness.otpPepperConfigured).toBe(true);
    expect(readiness.smsTermiiConfigured).toBe(true);
    expect(readiness.emailResendConfigured).toBe(true);
    expect(readiness.webPushServerConfigured).toBe(true);
    expect(readiness.webPushClientKeyMatches).toBe(true);
    expect(readiness.whatsappConfigured).toBe(true);
  });

  it("keeps providers unready when only unrelated or incomplete credentials exist", () => {
    const readiness = readCommsProviderReadiness({
      TRC_TERMII_API_KEY: "legacy-key",
      TRC_VAPID_PUBLIC_KEY: "legacy-public",
      NEXT_PUBLIC_TRC_VAPID_PUBLIC_KEY: "different-public",
    });

    expect(readiness.smsTermiiConfigured).toBe(false);
    expect(readiness.webPushServerConfigured).toBe(false);
    expect(readiness.webPushClientKeyMatches).toBe(false);
  });

  it("recognises Africa's Talking credentials through the shared SMS adapter keys", () => {
    const readiness = readCommsProviderReadiness({
      TRC_SMS_PROVIDER: "africastalking",
      TRC_SMS_API_KEY: "sms-key",
      TRC_SMS_SENDER_ID: "TRC",
      TRC_AT_USERNAME: "sandbox",
    });
    expect(readiness.smsAfricasTalkingConfigured).toBe(true);
  });
});
