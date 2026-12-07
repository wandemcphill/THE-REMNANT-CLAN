export type SendResult = {
  ok: boolean;
  status: "sent" | "failed";
  providerMessageId?: string;
  error?: string;
  permanent?: boolean;
  costMinor?: number;
};

type FetchLike = typeof fetch;

export async function sendWhatsAppTemplate(
  input: {
    to: string;
    templateKey: string;
    language?: string;
    variables?: string[];
    marketing?: boolean;
  },
  env: {
    token?: string;
    phoneNumberId?: string;
  } = {
    token: process.env.META_WHATSAPP_TOKEN,
    phoneNumberId: process.env.META_WHATSAPP_PHONE_NUMBER_ID,
  },
  fetchImpl: FetchLike = fetch
): Promise<SendResult> {
  if (!env.token || !env.phoneNumberId) {
    return {
      ok: false,
      status: "failed",
      permanent: true,
      error: "WhatsApp Cloud API credentials are not configured",
    };
  }
  if (!/^\+[1-9]\d{7,14}$/.test(input.to)) {
    return { ok: false, status: "failed", permanent: true, error: "invalid phone number" };
  }
  const response = await fetchImpl(
    `https://graph.facebook.com/v21.0/${env.phoneNumberId}/messages`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${env.token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: input.to.replace(/^\+/, ""),
        type: "template",
        template: {
          name: input.templateKey,
          language: { code: input.language || "en" },
          components: input.variables?.length
            ? [
                {
                  type: "body",
                  parameters: input.variables.map((text) => ({ type: "text", text })),
                },
              ]
            : undefined,
        },
      }),
    }
  ).catch(() => null);
  if (!response?.ok) {
    return {
      ok: false,
      status: "failed",
      permanent: false,
      error: "WhatsApp provider rejected the template send",
    };
  }
  const body = (await response.json().catch(() => ({}))) as {
    messages?: { id?: string }[];
  };
  return {
    ok: true,
    status: "sent",
    providerMessageId: body.messages?.[0]?.id,
    costMinor: input.marketing ? undefined : undefined,
  };
}
