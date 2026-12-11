import { sendEmail, emailHtml } from "@/lib/communications/email";
import { sendSms } from "@/lib/communications/sms";
import { renderTemplate } from "@/lib/communications/templates";
import { sendWebPush, subscriptionIsComplete, type PushSubscriptionRecord } from "@/lib/communications/push";
import { sendWhatsAppTemplate, type SendResult } from "@/lib/communications/whatsapp-cloud";
import { providerAcceptanceOk } from "@/lib/communications/write-result";

export type Preflight = {
  ok?: boolean;
  reason?: string;
  channel?: string;
  category?: string;
  template_key?: string;
  template_variables?: Record<string, string> | null;
  destination?: string | null;
  link_url?: string | null;
  event_type?: string;
  recipient_user_id?: string;
};

function variablesOf(row: Preflight): Record<string, string> {
  const source = row.template_variables || {};
  const values: Record<string, string> = {};
  for (const [key, value] of Object.entries(source)) {
    if (value != null && value !== "") values[key] = String(value);
  }
  if (!values.url && row.link_url) values.url = row.link_url;
  if (!values.title && row.event_type) values.title = row.event_type;
  return values;
}

const WORKER_BATCH_CONCURRENCY = 10;

type WorkerInput = {
  ids: string[];
  preflight: (id: string) => Promise<Preflight>;
  commitInApp: (id: string) => Promise<{ ok?: boolean; reason?: string }>;
  mark: (args: {
    id: string;
    status: string;
    providerMessageId?: string | null;
    error?: string | null;
    permanent?: boolean;
    costMinor?: number | null;
  }) => Promise<{ ok?: boolean; error?: string } | void>;
  loadPush: (userId: string) => Promise<PushSubscriptionRecord | PushSubscriptionRecord[] | null>;
  disablePush: (endpoint: string) => Promise<void>;
  sendWhatsApp?: typeof sendWhatsAppTemplate;
  sendSms?: typeof sendSms;
  sendEmail?: typeof sendEmail;
  sendWebPush?: typeof sendWebPush;
};

async function processSingleClaimedMessage(
  id: string,
  input: WorkerInput
): Promise<{ id: string; status: string }> {
  const row = await input.preflight(id);
  if (!row.ok) {
    return { id, status: row.reason || "skipped" };
  }
  if (row.channel === "in_app") {
    const committed = await input.commitInApp(id);
    if (committed.ok) {
      return { id, status: "accepted" };
    }
    let marked: { ok?: boolean; error?: string } | void;
    try {
      marked = await input.mark({
        id,
        status: "failed",
        error: committed.reason || "in-app notification was not stored",
        permanent: false,
      });
    } catch {
      return { id, status: "mark_failed" };
    }
    if (marked && marked.ok === false) {
      return { id, status: "mark_failed" };
    }
    return { id, status: committed.reason || "failed" };
  }

  let outcome: SendResult = {
    ok: false,
    status: "failed",
    permanent: true,
    error: "unsupported channel",
  };
  try {
    const variables = variablesOf(row);
    const text = renderTemplate(String(row.template_key), variables);
    if (row.channel === "whatsapp") {
      if (!row.destination) {
        outcome = { ok: false, status: "failed", permanent: true, error: "missing destination" };
      } else {
        outcome = await (input.sendWhatsApp || sendWhatsAppTemplate)({
          to: row.destination,
          templateKey: String(row.template_key),
          variables,
          marketing: row.category === "sponsor_marketing",
        });
      }
    } else if (row.channel === "sms") {
      if (!row.destination) {
        outcome = { ok: false, status: "failed", permanent: true, error: "missing destination" };
      } else {
        outcome = await (input.sendSms || sendSms)({
          to: row.destination,
          body: text,
          channel: row.category === "sponsor_marketing" ? "generic" : "dnd",
        });
      }
    } else if (row.channel === "email") {
      if (!row.destination) {
        outcome = { ok: false, status: "failed", permanent: true, error: "missing destination" };
      } else {
        outcome = await (input.sendEmail || sendEmail)({
          to: row.destination,
          subject: variables.title || String(row.event_type),
          html: emailHtml(text, row.link_url || variables.url || null),
        });
      }
    } else if (row.channel === "push" && row.recipient_user_id) {
      let loaded: PushSubscriptionRecord | PushSubscriptionRecord[] | null = null;
      let loadFailed: string | null = null;
      try {
        loaded = await input.loadPush(row.recipient_user_id);
      } catch (err) {
        loadFailed = err instanceof Error ? err.message : "push subscription lookup failed";
      }
      if (loadFailed) {
        outcome = { ok: false, status: "failed", permanent: false, error: loadFailed };
      } else {
        const subscriptions = (Array.isArray(loaded) ? loaded : loaded ? [loaded] : []).filter(
          subscriptionIsComplete
        );
        if (subscriptions.length === 0) {
          outcome = { ok: false, status: "failed", permanent: true, error: "no push subscription" };
        } else {
          let firstOk: SendResult | null = null;
          let lastError: SendResult | null = null;
          let allPermanent = true;
          for (const subscription of subscriptions) {
            const pushed = await (input.sendWebPush || sendWebPush)({
              subscription,
              title: variables.title || String(row.event_type),
              body: text,
              url: row.link_url || "/notifications",
            });
            if (pushed.disableSubscription) {
              await input.disablePush(subscription.endpoint);
            }
            if (pushed.ok) {
              firstOk = firstOk ?? pushed;
            } else {
              lastError = pushed;
              if (!pushed.permanent) allPermanent = false;
            }
          }
          outcome = firstOk ?? {
            ok: false,
            status: "failed",
            permanent: allPermanent,
            error: lastError?.error || "push delivery failed",
          };
        }
      }
    }
  } catch (error) {
    outcome = {
      ok: false,
      status: "failed",
      permanent: true,
      error: error instanceof Error ? error.message : "template rejected",
    };
  }

  if (
    !providerAcceptanceOk({
      channel: row.channel,
      ok: outcome.ok,
      providerMessageId: outcome.providerMessageId,
    })
  ) {
    outcome = {
      ok: false,
      status: "failed",
      permanent: outcome.ok ? false : Boolean(outcome.permanent),
      error: outcome.ok
        ? "provider did not accept the message"
        : outcome.error || "provider did not accept the message",
      providerMessageId: outcome.providerMessageId,
      costMinor: outcome.costMinor,
    };
  }

  let marked: { ok?: boolean; error?: string } | void;
  try {
    marked = await input.mark({
      id,
      status: outcome.ok ? "sent" : "failed",
      providerMessageId: outcome.providerMessageId || null,
      error: outcome.error || null,
      permanent: Boolean(outcome.permanent),
      costMinor: outcome.costMinor ?? null,
    });
  } catch {
    return { id, status: "mark_failed" };
  }
  if (marked && marked.ok === false) {
    return { id, status: "mark_failed" };
  }
  return { id, status: outcome.ok ? "accepted" : outcome.status };
}

export async function processClaimedMessages(input: WorkerInput): Promise<{ id: string; status: string }[]> {
  const results: { id: string; status: string }[] = [];
  for (let i = 0; i < input.ids.length; i += WORKER_BATCH_CONCURRENCY) {
    const chunk = input.ids.slice(i, i + WORKER_BATCH_CONCURRENCY);
    const settled = await Promise.allSettled(
      chunk.map((id) => processSingleClaimedMessage(id, input))
    );
    for (let j = 0; j < chunk.length; j += 1) {
      const outcome = settled[j];
      if (outcome.status === "fulfilled") {
        results.push(outcome.value);
      } else {
        results.push({ id: chunk[j], status: "failed" });
      }
    }
  }
  return results;
}
