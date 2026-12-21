import type { SendResult } from "@/lib/communications/whatsapp-cloud";

type FetchLike = typeof fetch;

export type SmsEnv = {
  provider?: string;
  apiKey?: string;
  senderId?: string;
  username?: string;
  /** Account-specific HTTPS API base URL shown in the Termii dashboard. */
  baseUrl?: string;
};

const ACCEPTED_AT = new Set([100, 101, 102]);

export function providerCostMinor(raw: unknown): number | undefined {
  const text = String(raw ?? "").trim();
  const match = text.match(/^([A-Z]{3})\s+(\d+(?:\.\d+)?)$/);
  if (!match) return undefined;
  const amount = Number(match[2]);
  if (!Number.isFinite(amount)) return undefined;
  return Math.round(amount * 100);
}

export async function sendSms(
  input: { to: string; body: string; channel?: "dnd" | "generic" },
  env: SmsEnv = {
    provider: process.env.TRC_SMS_PROVIDER,
    apiKey: process.env.TRC_SMS_API_KEY,
    senderId: process.env.TRC_SMS_SENDER_ID,
    username: process.env.TRC_AT_USERNAME,
    baseUrl: process.env.TRC_TERMII_BASE_URL,
  },
  fetchImpl: FetchLike = fetch
): Promise<SendResult> {
  if (!env.apiKey || !env.senderId) {
    return {
      ok: false,
      status: "failed",
      permanent: true,
      error: "SMS provider credentials are not configured",
    };
  }
  if (!/^\+[1-9]\d{7,14}$/.test(input.to)) {
    return { ok: false, status: "failed", permanent: true, error: "invalid phone number" };
  }
  const provider = (env.provider || "termii").toLowerCase();
  if (provider === "africastalking") {
    return sendAfricasTalking(input, env, fetchImpl);
  }
  return sendTermii(input, env, fetchImpl);
}

async function sendTermii(
  input: { to: string; body: string; channel?: "dnd" | "generic" },
  env: SmsEnv,
  fetchImpl: FetchLike
): Promise<SendResult> {
  const baseUrl = (env.baseUrl || "https://api.ng.termii.com").trim().replace(/\\/+$/, "");
  // Termii provisions an account-specific base URL. Never permit an insecure
  // or malformed host to be used for a request carrying the API key.
  if (!/^https:\\/\\/[a-z0-9.-]+(?::\\d+)?$/i.test(baseUrl)) {
    return { ok: false, status: "failed", permanent: true, error: "Termii base URL must be a valid HTTPS origin" };
  }
  const response = await fetchImpl(`${baseUrl}/api/sms/send`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      to: input.to.replace(/^\+/, ""),
      from: env.senderId,
      sms: input.body,
      type: "plain",
      channel: input.channel || "dnd",
      api_key: env.apiKey,
    }),
  }).catch(() => null);
  if (!response) {
    return { ok: false, status: "failed", permanent: false, error: "SMS provider unreachable" };
  }
  const payload = (await response.json().catch(() => ({}))) as {
    message_id?: string;
    code?: string;
    message?: string;
  };
  const text = `${payload.code || ""} ${payload.message || ""}`.toLowerCase();
  if (!response.ok || text.includes("rejected")) {
    return {
      ok: false,
      status: "failed",
      permanent: text.includes("rejected"),
      error: "SMS provider rejected the message",
    };
  }
  const providerMessageId = payload.message_id?.trim();
  if (!providerMessageId) {
    return {
      ok: false,
      status: "failed",
      permanent: false,
      error: "SMS provider did not accept the message",
    };
  }
  return {
    ok: true,
    status: "sent",
    providerStatus: "accepted",
    providerMessageId,
  };
}

async function sendAfricasTalking(
  input: { to: string; body: string },
  env: SmsEnv,
  fetchImpl: FetchLike
): Promise<SendResult> {
  if (!env.username) {
    return {
      ok: false,
      status: "failed",
      permanent: true,
      error: "Africa's Talking username is not configured",
    };
  }
  const form = new URLSearchParams({
    username: env.username,
    to: input.to,
    message: input.body,
    from: env.senderId || "",
  });
  const response = await fetchImpl("https://api.africastalking.com/version1/messaging", {
    method: "POST",
    headers: {
      apiKey: env.apiKey || "",
      Accept: "application/json",
    },
    body: form,
  }).catch(() => null);
  if (!response) {
    return { ok: false, status: "failed", permanent: false, error: "SMS provider unreachable" };
  }
  const payload = (await response.json().catch(() => ({}))) as {
    SMSMessageData?: {
      Recipients?: { statusCode?: number; messageId?: string; cost?: string }[];
    };
  };
  const recipient = payload.SMSMessageData?.Recipients?.[0];
  if (response.status !== 201 || !recipient || !ACCEPTED_AT.has(Number(recipient.statusCode))) {
    return {
      ok: false,
      status: "failed",
      permanent: false,
      error: "SMS provider rejected the message",
    };
  }
  const providerMessageId = recipient.messageId?.trim();
  if (!providerMessageId) {
    return {
      ok: false,
      status: "failed",
      permanent: false,
      error: "SMS provider did not accept the message",
    };
  }
  return {
    ok: true,
    status: "sent",
    providerStatus: "accepted",
    providerMessageId,
    costMinor: providerCostMinor(recipient.cost),
  };
}

export function smsStopRequested(body: string): boolean {
  return /^\s*(stop|stopall|unsubscribe)\b/i.test(body);
}
