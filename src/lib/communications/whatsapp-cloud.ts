import { orderedTemplateParams } from "@/lib/communications/templates";

export type SendResult = {
  ok: boolean;
  status: "sent" | "failed";
  providerMessageId?: string;
  error?: string;
  permanent?: boolean;
  costMinor?: number;
  providerStatus?: "accepted";
};

type FetchLike = typeof fetch;

/** Latest Graph API version on Meta's changelog, verified 8 Dec 2026. */
export const DEFAULT_GRAPH_VERSION = "v27.0";

export function graphApiVersion(configured?: string | null): string {
  const raw = configured == null ? "" : configured.trim();
  const version = raw === "" ? DEFAULT_GRAPH_VERSION : raw;
  if (!/^v\d+\.\d+$/.test(version)) {
    throw new Error("invalid Graph API version");
  }
  return version;
}

export async function sendWhatsAppTemplate(
  input: {
    to: string;
    templateKey: string;
    language?: string;
    variables?: Record<string, string | null | undefined>;
    marketing?: boolean;
  },
  env: {
    token?: string;
    phoneNumberId?: string;
    graphVersion?: string;
  } = {
    token: process.env.META_WHATSAPP_TOKEN,
    phoneNumberId: process.env.META_WHATSAPP_PHONE_NUMBER_ID,
    graphVersion: process.env.META_GRAPH_API_VERSION,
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
  let parameters: string[];
  try {
    parameters = orderedTemplateParams(input.templateKey, input.variables || {});
  } catch (error) {
    return {
      ok: false,
      status: "failed",
      permanent: true,
      error: error instanceof Error ? error.message : "unknown template",
    };
  }
  let version: string;
  try {
    version = graphApiVersion(env.graphVersion);
  } catch (error) {
    return {
      ok: false,
      status: "failed",
      permanent: true,
      error: error instanceof Error ? error.message : "invalid Graph API version",
    };
  }
  const response = await fetchImpl(
    `https://graph.facebook.com/${version}/${env.phoneNumberId}/messages`,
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
          components: [
            {
              type: "body",
              parameters: parameters.map((text) => ({ type: "text", text })),
            },
          ],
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
  const providerMessageId = body.messages?.[0]?.id;
  if (!providerMessageId) {
    return {
      ok: false,
      status: "failed",
      permanent: false,
      error: "WhatsApp provider did not accept the message",
    };
  }
  return {
    ok: true,
    status: "sent",
    providerStatus: "accepted",
    providerMessageId,
  };
}
