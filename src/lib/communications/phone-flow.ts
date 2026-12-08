import { createHmac, randomInt } from "node:crypto";
import { sendSms, type SmsEnv } from "@/lib/communications/sms";

export function generateOtpCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, "0");
}

export function otpHmac(code: string, pepper: string): string {
  return createHmac("sha256", pepper).update(code).digest("hex");
}

type ReserveResult = { ok?: boolean; reason?: string; phone_e164?: string };
type StoreResult = { stored?: boolean; reason?: string };

export async function requestPhoneVerification(input: {
  userId: string;
  phone: string;
  pepper?: string;
  reserve: (userId: string, phone: string) => Promise<ReserveResult>;
  store: (userId: string, phone: string, hmac: string) => Promise<StoreResult>;
  send?: typeof sendSms;
  env?: SmsEnv;
}): Promise<{ ok: boolean; status: number; body: Record<string, unknown> }> {
  const pepper = input.pepper ?? process.env.TRC_OTP_PEPPER ?? "";
  if (!pepper) {
    return { ok: false, status: 503, body: { ok: false, error: "phone verification is not configured" } };
  }
  const reserved = await input.reserve(input.userId, input.phone);
  if (!reserved.ok) {
    return {
      ok: false,
      status: reserved.reason?.includes("rate") ? 429 : 400,
      body: { ok: false, error: reserved.reason || "phone was not accepted", verified: false },
    };
  }
  const code = generateOtpCode();
  const sent = await (input.send || sendSms)(
    {
      to: String(reserved.phone_e164),
      body: `Your TRC verification code is ${code}`,
      channel: "dnd",
    },
    input.env
  );
  if (!sent.ok) {
    return {
      ok: false,
      status: 502,
      body: { ok: false, error: "SMS provider did not accept the code", verified: false },
    };
  }
  const stored = await input.store(input.userId, String(reserved.phone_e164), otpHmac(code, pepper));
  if (!stored.stored) {
    return { ok: false, status: 500, body: { ok: false, error: "verification could not be stored", verified: false } };
  }
  return {
    ok: true,
    status: 200,
    body: { ok: true, sent: true, verified: false, phone_e164: reserved.phone_e164 },
  };
}
