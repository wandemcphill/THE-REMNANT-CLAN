import type { SendResult } from "@/lib/communications/whatsapp-cloud";

export type PushSubscriptionRecord = {
  endpoint: string;
  p256dh: string;
  auth: string;
};

export function subscriptionIsComplete(input: Partial<PushSubscriptionRecord> | null): input is PushSubscriptionRecord {
  return Boolean(input?.endpoint && input.p256dh && input.auth && input.endpoint.startsWith("https://"));
}

export async function sendWebPush(
  input: { subscription: PushSubscriptionRecord; title: string; body: string; url: string },
  env: { publicKey?: string; privateKey?: string; subject?: string } = {
    publicKey: process.env.WEB_PUSH_VAPID_PUBLIC_KEY,
    privateKey: process.env.WEB_PUSH_VAPID_PRIVATE_KEY,
    subject: process.env.WEB_PUSH_VAPID_SUBJECT,
  }
): Promise<SendResult & { disableSubscription?: boolean }> {
  if (!env.publicKey || !env.privateKey) {
    return {
      ok: false,
      status: "failed",
      permanent: true,
      error: "Web Push VAPID keys are not configured",
    };
  }
  let webpush: {
    setVapidDetails: (subject: string, publicKey: string, privateKey: string) => void;
    sendNotification: (
      subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
      payload: string
    ) => Promise<{ statusCode?: number }>;
  };
  try {
    const loaded = await import("web-push");
    webpush = (loaded.default ?? loaded) as typeof webpush;
  } catch {
    return {
      ok: false,
      status: "failed",
      permanent: true,
      error: "web-push package is not installed",
    };
  }
  webpush.setVapidDetails(env.subject || "mailto:live@theremnantclan.com", env.publicKey, env.privateKey);
  try {
    const response = await webpush.sendNotification(
      {
        endpoint: input.subscription.endpoint,
        keys: { p256dh: input.subscription.p256dh, auth: input.subscription.auth },
      },
      JSON.stringify({ title: input.title, body: input.body, url: input.url })
    );
    const statusCode = Number(response.statusCode);
    if (!Number.isFinite(statusCode) || statusCode < 200 || statusCode >= 300) {
      return {
        ok: false,
        status: "failed",
        permanent: false,
        error: statusCode ? `push endpoint ${statusCode}` : "push provider did not accept the message",
      };
    }
    return {
      ok: true,
      status: "sent",
      providerStatus: "accepted",
      providerMessageId: String(statusCode),
    };
  } catch (error) {
    const statusCode = (error as { statusCode?: number }).statusCode;
    return {
      ok: false,
      status: "failed",
      permanent: statusCode === 404 || statusCode === 410,
      disableSubscription: statusCode === 404 || statusCode === 410,
      error: statusCode ? `push endpoint ${statusCode}` : "push delivery failed",
    };
  }
}
