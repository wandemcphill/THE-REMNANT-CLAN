import type { SendResult } from "@/lib/communications/whatsapp-cloud";

type FetchLike = typeof fetch;

export async function sendSms(
  input: { to: string; body: string },
  env: {
    provider?: string;
    apiKey?: string;
    senderId?: string;
  } = {
    provider: process.env.TRC_SMS_PROVIDER,
    apiKey: process.env.TRC_SMS_API_KEY,
    senderId: process.env.TRC_SMS_SENDER_ID,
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
  const endpoint =
    provider === "africastalking"
      ? "https://api.africastalking.com/version1/messaging"
      : "https://api.ng.termii.com/api/sms/send";
  const response = await fetchImpl(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(provider === "africastalking"
        ? { apiKey: env.apiKey }
        : {}),
    },
    body: JSON.stringify(
      provider === "africastalking"
        ? { to: input.to, from: env.senderId, message: input.body }
        : {
            to: input.to.replace(/^\+/, ""),
            from: env.senderId,
            sms: input.body,
            type: "plain",
            channel: "dnd",
            api_key: env.apiKey,
          }
    ),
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
  if (!response.ok || text.includes("dnd") || text.includes("rejected")) {
    return {
      ok: false,
      status: "failed",
      permanent: text.includes("dnd") || text.includes("rejected"),
      error: text.includes("dnd") ? "dnd_blocked" : "SMS provider rejected the message",
    };
  }
  return { ok: true, status: "sent", providerMessageId: payload.message_id };
}

export function smsStopRequested(body: string): boolean {
  return /^\s*stop\b/i.test(body);
}
