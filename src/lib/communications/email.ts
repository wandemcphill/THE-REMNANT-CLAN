import type { SendResult } from "@/lib/communications/whatsapp-cloud";

type FetchLike = typeof fetch;

export async function sendEmail(
  input: { to: string; subject: string; html: string },
  env: { apiKey?: string; from?: string } = {
    apiKey: process.env.RESEND_API_KEY,
    from: process.env.TRC_FROM_EMAIL,
  },
  fetchImpl: FetchLike = fetch
): Promise<SendResult> {
  if (!env.apiKey) {
    return {
      ok: false,
      status: "failed",
      permanent: true,
      error: "Email provider credentials are not configured",
    };
  }
  if (!input.to.includes("@")) {
    return { ok: false, status: "failed", permanent: true, error: "invalid email" };
  }
  const response = await fetchImpl("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: env.from || "The Remnant Clan <live@theremnantclan.com>",
      to: [input.to],
      subject: input.subject,
      html: input.html,
    }),
  }).catch(() => null);
  if (!response?.ok) {
    return { ok: false, status: "failed", permanent: false, error: "email provider rejected the message" };
  }
  const body = (await response.json().catch(() => ({}))) as { id?: string };
  return { ok: true, status: "sent", providerMessageId: body.id };
}
