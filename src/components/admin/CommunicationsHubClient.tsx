"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { EmptyState, LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";
import { createClient } from "@/lib/supabase/client";
import { renderTemplate, templateForEvent, TEMPLATES } from "@/lib/communications/templates";
import { failureVisibilityNote } from "@/lib/communications/retry-policy";
import { deliveryTruthFromCounts } from "@/lib/communications/write-result";
import type { CommsProviderReadiness } from "@/lib/communications/readiness";
import { feedbackTone } from "@/lib/ui/feedback-tone";

const BUILDER_EVENTS = [
  "competition_published",
  "voting_open",
  "voting_closing",
  "voting_closed",
  "results_published",
  "next_round",
  "raffle_open",
  "raffle_closing",
  "raffle_closed",
  "host_live",
  "platform_live",
  "affiliate_live",
  "session_reminder",
  "sponsor_campaign_active",
  "sponsor_offer",
] as const;

const FILTER_EVENTS = [
  ...BUILDER_EVENTS,
  "raffle_winner",
  "raffle_personal",
  "arena_winner",
] as const;

const CHANNELS = ["in_app", "push", "whatsapp", "sms", "email"] as const;
const PAID_CHANNELS = ["sms", "whatsapp", "email"] as const;
const RATE_CATEGORIES = ["competition_raffle", "live_alerts", "sponsor_marketing"] as const;
const OUTBOX_STATUSES = [
  "pending",
  "processing",
  "failed",
  "suppressed",
  "sent",
  "delivered",
  "read",
] as const;

export type CommRateCardRow = {
  channel: string;
  category: string;
  cost_minor: number;
};

export type CommTopErrorRow = {
  error: string;
  count: number;
};

export type CommOverview = {
  counts?: Record<string, number>;
  due_now?: number;
  stuck_processing?: number;
  test_mode?: boolean;
  daily_budget_minor?: number;
  spent_today_minor?: number;
  max_per_user_per_day?: number;
  quiet_start?: string;
  quiet_end?: string;
  quiet_timezone?: string;
  allowlist_count?: number;
  test_allowlist?: string[];
  worker_url?: string | null;
  rate_card?: CommRateCardRow[];
  top_errors?: CommTopErrorRow[];
  campaign_delivery?: number;
};

export type CommOutboxRow = {
  id: string;
  recipient_user_id: string;
  recipient_username?: string | null;
  event_type: string;
  category: string;
  channel: string;
  template_key: string;
  title?: string | null;
  link_url?: string | null;
  status: string;
  is_test: boolean;
  attempt_count: number;
  permanent_failure: boolean;
  provider_status?: string | null;
  last_error?: string | null;
  cost_minor?: number | null;
  scheduled_at?: string | null;
  next_attempt_at?: string | null;
  locked_until?: string | null;
  created_at: string;
  sent_at?: string | null;
  failed_at?: string | null;
  context_id?: string | null;
};

type SchedulerStatus = {
  pg_cron?: boolean;
  pg_net?: boolean;
  vault_available?: boolean;
  vault_secret_present?: boolean;
  worker_url_set?: boolean;
  worker_url?: string | null;
  jobs?: Array<{ jobname: string; schedule: string; active: boolean }>;
};

type WorkerRunSummary = {
  ranAt: string;
  claimed: number;
  tally: Record<string, number>;
  ok: boolean;
};

function readinessPill(ok: boolean | undefined, label: string) {
  return (
    <span
      key={label}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
        ok
          ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
          : "border-zinc-500/30 bg-white/5 text-zinc-400"
      }`}
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${ok ? "bg-emerald-400" : "bg-zinc-500"}`}
      />
      {label}
    </span>
  );
}

/** Add one full UTC day to a YYYY-MM-DD end date so `< p_to` is inclusive of that day. */
function inclusiveEndDateIso(dateStr: string): string | null {
  const trimmed = dateStr.trim();
  if (!trimmed) return null;
  const d = new Date(`${trimmed}T00:00:00.000Z`);
  if (Number.isNaN(d.getTime())) return null;
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString();
}

export function CommunicationsHubClient({
  initial,
  initialError = null,
  viewerUserId = null,
}: {
  initial: CommOverview;
  initialError?: string | null;
  viewerUserId?: string | null;
}) {
  const [overview, setOverview] = useState<CommOverview>(initial);
  const [eventType, setEventType] = useState<(typeof BUILDER_EVENTS)[number]>("host_live");
  const [contextId, setContextId] = useState("");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("/live");
  const [channels, setChannels] = useState<string[]>([]);
  const [schedule, setSchedule] = useState("");
  const [confirm, setConfirm] = useState(false);

  const [filterChannel, setFilterChannel] = useState("");
  const [filterEvent, setFilterEvent] = useState("");
  const [filterContext, setFilterContext] = useState("");
  const [filterFrom, setFilterFrom] = useState("");
  const [filterTo, setFilterTo] = useState("");

  const [msg, setMsg] = useState<string | null>(initialError);
  const [busy, setBusy] = useState(false);
  const [confirmCancelQueued, setConfirmCancelQueued] = useState(false);

  // Worker console & readiness state
  const [workerLimit, setWorkerLimit] = useState("25");
  const [workerBusy, setWorkerBusy] = useState(false);
  const [reminderBusy, setReminderBusy] = useState(false);
  const [lastWorkerRun, setLastWorkerRun] = useState<WorkerRunSummary | null>(null);
  const [envReadiness, setEnvReadiness] = useState<CommsProviderReadiness | null>(null);
  const [schedulerStatus, setSchedulerStatus] = useState<SchedulerStatus | null>(null);
  const [readinessError, setReadinessError] = useState<string | null>(null);

  // Outbox inspector state
  const [outboxRows, setOutboxRows] = useState<CommOutboxRow[]>([]);
  const [outboxStatus, setOutboxStatus] = useState<string>("failed");
  const [outboxChannel, setOutboxChannel] = useState<string>("");
  const [outboxEvent, setOutboxEvent] = useState<string>("");
  const [outboxTestOnly, setOutboxTestOnly] = useState<boolean>(false);
  const [outboxLoading, setOutboxLoading] = useState<boolean>(false);
  const [requeueBusyId, setRequeueBusyId] = useState<string | null>(null);

  // Safeguards state (synced from overview)
  const [testMode, setTestMode] = useState(initial.test_mode !== false);
  const [budget, setBudget] = useState(String(initial.daily_budget_minor ?? 0));
  const [perUser, setPerUser] = useState(String(initial.max_per_user_per_day ?? 3));
  const [quietStart, setQuietStart] = useState(
    String(initial.quiet_start || "22:00").slice(0, 5)
  );
  const [quietEnd, setQuietEnd] = useState(
    String(initial.quiet_end || "07:00").slice(0, 5)
  );
  const [quietTimezone, setQuietTimezone] = useState(
    initial.quiet_timezone || "Africa/Lagos"
  );
  const [workerUrl, setWorkerUrl] = useState(initial.worker_url || "");
  const [allowlist, setAllowlist] = useState(
    Array.isArray(initial.test_allowlist) ? initial.test_allowlist.join(", ") : ""
  );
  const [rateChannel, setRateChannel] = useState("email");
  const [rateCategory, setRateCategory] = useState("competition_raffle");
  const [rateCost, setRateCost] = useState("");

  function syncSafeguardsFromOverview(next: CommOverview) {
    setTestMode(next.test_mode !== false);
    if (next.daily_budget_minor !== undefined) setBudget(String(next.daily_budget_minor));
    if (next.max_per_user_per_day !== undefined) setPerUser(String(next.max_per_user_per_day));
    if (next.quiet_start) setQuietStart(String(next.quiet_start).slice(0, 5));
    if (next.quiet_end) setQuietEnd(String(next.quiet_end).slice(0, 5));
    if (next.quiet_timezone) setQuietTimezone(next.quiet_timezone);
    if (next.worker_url !== undefined) setWorkerUrl(next.worker_url || "");
    if (Array.isArray(next.test_allowlist)) {
      setAllowlist(next.test_allowlist.join(", "));
    }
  }

  const loadReadiness = useCallback(async () => {
    setReadinessError(null);
    try {
      const res = await fetch("/api/communications/worker", {
        method: "GET",
        cache: "no-store",
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        env?: CommsProviderReadiness;
        scheduler?: SchedulerStatus | null;
        schedulerError?: string | null;
      };
      if (!res.ok) {
        setReadinessError(body.error || `Readiness check failed (${res.status})`);
        return;
      }
      if (body.env) setEnvReadiness(body.env);
      setSchedulerStatus(body.scheduler ?? null);
      if (body.schedulerError) setReadinessError(body.schedulerError);
    } catch {
      setReadinessError("Network error while checking worker readiness.");
    }
  }, []);

  const loadOutbox = useCallback(
    async (opts?: {
      status?: string;
      channel?: string;
      event?: string;
      testOnly?: boolean;
    }) => {
      const nextStatus = opts?.status ?? outboxStatus;
      const nextChannel = opts?.channel ?? outboxChannel;
      const nextEvent = opts?.event ?? outboxEvent;
      const nextTestOnly = opts?.testOnly ?? outboxTestOnly;
      setOutboxLoading(true);
      try {
        const supabase = createClient();
        const { data, error } = await supabase.rpc("trc_comm_admin_list_outbox", {
          p_status: nextStatus || null,
          p_channel: nextChannel || null,
          p_event_type: nextEvent || null,
          p_is_test: nextTestOnly ? true : null,
          p_limit: 50,
        });
        if (error) {
          setMsg(error.message);
          setOutboxRows([]);
          return;
        }
        setOutboxRows(Array.isArray(data) ? (data as CommOutboxRow[]) : []);
      } finally {
        setOutboxLoading(false);
      }
    },
    [outboxChannel, outboxEvent, outboxStatus, outboxTestOnly]
  );

  useEffect(() => {
    void loadReadiness();
    void loadOutbox({ status: "failed", channel: "", event: "", testOnly: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const templateKey = templateForEvent(eventType);
  const preview = useMemo(() => {
    if (!templateKey) return "This event has no approved template.";
    try {
      return renderTemplate(templateKey, {
        title: title || eventType,
        url: url || "/notifications",
        outcome: "You were not selected",
        rank: "1",
        payout: "0",
      });
    } catch {
      return TEMPLATES[templateKey].text;
    }
  }, [templateKey, title, eventType, url]);

  function filterArgs() {
    return {
      p_channel: filterChannel || null,
      p_event_type: filterEvent || null,
      p_context_id: filterContext.trim() || null,
      p_from: filterFrom ? new Date(`${filterFrom}T00:00:00.000Z`).toISOString() : null,
      p_to: inclusiveEndDateIso(filterTo),
    };
  }

  async function refresh(syncForms = false) {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_comm_admin_overview", filterArgs());
    if (error) {
      setMsg(error.message);
      return;
    }
    const next = (data || {}) as CommOverview;
    setOverview(next);
    if (syncForms) syncSafeguardsFromOverview(next);
  }

  async function runWorkerNow() {
    setWorkerBusy(true);
    setMsg(null);
    const limit = Math.min(100, Math.max(1, Number(workerLimit) || 25));
    try {
      const res = await fetch("/api/communications/worker", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ limit }),
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        claimed?: number;
        results?: Array<{ id: string; status: string }>;
      };
      if (!res.ok) {
        setMsg(body.error || `Worker failed (${res.status})`);
        return;
      }
      const tally: Record<string, number> = {};
      for (const row of body.results || []) {
        tally[row.status] = (tally[row.status] || 0) + 1;
      }
      setLastWorkerRun({
        ranAt: new Date().toLocaleTimeString(),
        claimed: body.claimed ?? 0,
        tally,
        ok: Boolean(body.ok),
      });
      const summaryText = Object.entries(tally)
        .map(([k, v]) => `${k}: ${v}`)
        .join(", ");
      setMsg(
        `Worker processed ${body.claimed ?? 0} due message(s)${summaryText ? ` (${summaryText})` : ""}.`
      );
      await Promise.all([refresh(), loadOutbox()]);
    } catch {
      setMsg("Network error while calling /api/communications/worker.");
    } finally {
      setWorkerBusy(false);
    }
  }

  async function enqueueRemindersNow() {
    setReminderBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/communications/reminders", {
        method: "POST",
      });
      const body = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        result?: Record<string, unknown> | null;
      };
      if (!res.ok) {
        setMsg(body.error || `Reminder check failed (${res.status})`);
        return;
      }
      const counts = body.result ? JSON.stringify(body.result) : "{}";
      setMsg(`Due reminders enqueued: ${counts}.`);
      await Promise.all([refresh(), loadOutbox()]);
    } catch {
      setMsg("Network error while calling /api/communications/reminders.");
    } finally {
      setReminderBusy(false);
    }
  }

  async function requeueMessage(messageId: string) {
    setRequeueBusyId(messageId);
    setMsg(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trc_comm_requeue_message", {
        p_id: messageId,
      });
      if (error) {
        setMsg(error.message);
        return;
      }
      const res = (data || {}) as { ok?: boolean; reason?: string };
      if (!res.ok) {
        setMsg(`Could not requeue message: ${res.reason || "refused"}`);
        return;
      }
      setMsg("Message requeued to pending (due now).");
      await Promise.all([refresh(), loadOutbox()]);
    } finally {
      setRequeueBusyId(null);
    }
  }

  async function dryRun() {
    setBusy(true);
    setMsg(null);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_comm_dry_run", {
      p_event_type: eventType,
      p_context_id: contextId.trim(),
      p_title: title || eventType,
      p_url: url,
      p_channels: channels.length ? channels : null,
    });
    setBusy(false);
    if (error) {
      setMsg(error.message);
      return;
    }
    const suppressed = data?.suppressed ? JSON.stringify(data.suppressed) : "{}";
    setMsg(
      `Dry run only. Eligible ${data?.eligible ?? 0} on ${data?.template_key}. Channels ${JSON.stringify(data?.channels || {})}. Suppressed ${suppressed}. Estimated cost ${data?.estimated_cost_minor ?? "unknown"}. Nothing was queued.`
    );
  }

  async function testDeliver() {
    setBusy(true);
    setMsg(null);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_comm_test_deliver", {
      p_event_type: eventType,
      p_context_id: contextId.trim(),
      p_title: title || eventType,
      p_url: url,
      p_channels: channels.length ? channels : null,
    });
    setBusy(false);
    if (error) {
      setMsg(error.message);
      return;
    }
    setMsg(
      data?.ok
        ? `Test delivery queued ${data.considered ?? 0} allowlist row(s). Real audience was not used.`
        : data?.reason || "Test delivery did not queue."
    );
    await Promise.all([refresh(), loadOutbox()]);
  }

  async function queueReal() {
    setBusy(true);
    setMsg(null);
    if (!confirm) {
      setBusy(false);
      setMsg("Confirm the real audience queue first.");
      return;
    }
    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_comm_fanout", {
      p_event_type: eventType,
      p_context_id: contextId.trim(),
      p_title: title || eventType,
      p_url: url,
      p_scheduled_at: schedule ? new Date(schedule).toISOString() : null,
      p_channels: channels.length ? channels : null,
    });
    setBusy(false);
    if (error) {
      setMsg(error.message);
      return;
    }
    setMsg(
      data?.blocked
        ? "Test mode is on, so the server refused a real audience queue."
        : `Queued ${data?.pending ?? 0} pending messages from ${data?.considered ?? 0} consented rows.`
    );
    setConfirm(false);
    await Promise.all([refresh(), loadOutbox()]);
  }

  async function cancelQueued() {
    const targetEvent = filterEvent || eventType;
    const targetContext = filterContext.trim() || contextId.trim() || null;
    setBusy(true);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("trc_comm_cancel_pending", {
        p_event_type: targetEvent,
        p_context_id: targetContext,
      });
      setConfirmCancelQueued(false);
      setMsg(error ? error.message : `Cancelled ${data?.cancelled ?? 0} pending messages.`);
      await Promise.all([refresh(), loadOutbox()]);
    } finally {
      setBusy(false);
    }
  }

  async function saveOperations(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMsg(null);
    const supabase = createClient();
    const ids = allowlist
      .split(/[\s,]+/)
      .map((value) => value.trim())
      .filter(Boolean);
    const patch: Record<string, unknown> = {
      test_mode: testMode,
      daily_budget_minor: Number(budget),
      max_per_user_per_day: Number(perUser),
      quiet_start: quietStart || "22:00",
      quiet_end: quietEnd || "07:00",
      quiet_timezone: quietTimezone.trim() || "Africa/Lagos",
      worker_url: workerUrl.trim() || null,
      test_allowlist: ids,
    };
    if (rateCost.trim()) {
      patch.rate_card = [
        { channel: rateChannel, category: rateCategory, cost_minor: Number(rateCost) },
      ];
    }
    const { error } = await supabase.rpc("trc_comm_update_settings", { p_patch: patch });
    if (error) {
      setBusy(false);
      setMsg(error.message);
      return;
    }
    const { data: scheduler, error: schedulerError } = await supabase.rpc(
      "trc_comm_install_scheduler"
    );
    const installed = scheduler as {
      installed?: boolean;
      http_ready?: boolean;
      reason?: string;
    } | null;
    setBusy(false);
    if (schedulerError || installed?.installed === false) {
      setMsg(
        schedulerError?.message ||
          installed?.reason ||
          "Safeguards saved. The scheduler was not registered."
      );
    } else if (installed?.http_ready === false) {
      setMsg(
        "Safeguards saved and cron jobs registered, but pg_net is not enabled (http_ready is false — worker HTTP ticks require pg_net)."
      );
    } else {
      setMsg("Safeguards saved. The scheduler registered its jobs.");
    }
    setRateCost("");
    await Promise.all([refresh(true), loadReadiness()]);
  }

  async function retryTransient() {
    setBusy(true);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_comm_retry_transient", {
      p_event_type: filterEvent || null,
    });
    setBusy(false);
    setMsg(error ? error.message : `Requeued ${data?.requeued ?? 0} transient failures.`);
    await Promise.all([refresh(), loadOutbox()]);
  }

  function addSelfToAllowlist() {
    if (!viewerUserId) return;
    const existing = allowlist
      .split(/[\s,]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (!existing.includes(viewerUserId)) {
      setAllowlist([...existing, viewerUserId].join(", "));
    }
  }

  const counts = Object.entries(overview.counts || {});
  const truth = deliveryTruthFromCounts(overview.counts);
  const rateCardMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const row of overview.rate_card || []) {
      map.set(`${row.channel}:${row.category}`, row.cost_minor);
    }
    return map;
  }, [overview.rate_card]);

  return (
    <div className="space-y-6">
      {msg ? <StatusBanner tone={feedbackTone(msg)} message={msg} /> : null}

      {/* Worker Operations & Readiness Console */}
      <section
        className="trc-sheet trc-texture-vault space-y-4 rounded-2xl p-5 sm:p-6"
        aria-label="Communications worker operations"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="trc-eyebrow">Worker operations</p>
            <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">
              Outbox worker &amp; readiness
            </h2>
            <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">
              Drain due outbox messages on demand, trigger due voting/raffle/session reminders,
              and verify server provider &amp; pg_cron/Vault readiness (booleans only — zero secret values).
            </p>
          </div>
          <button
            type="button"
            disabled={busy || workerBusy}
            onClick={() => void Promise.all([refresh(true), loadReadiness(), loadOutbox()])}
            className="trc-btn-quiet text-xs"
          >
            Refresh status
          </button>
        </div>

        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs text-[var(--trc-ink-muted)]">
            Batch limit (1–100)
            <input
              type="number"
              min={1}
              max={100}
              value={workerLimit}
              onChange={(e) => setWorkerLimit(e.target.value)}
              className="mt-1 block w-28 trc-field px-3 py-2 text-xs"
            />
          </label>
          <button
            type="button"
            disabled={workerBusy || busy}
            onClick={() => void runWorkerNow()}
            className="trc-btn-primary min-h-10 rounded-xl px-4 text-xs disabled:opacity-50"
          >
            {workerBusy ? "Running worker…" : "Run worker now"}
          </button>
          <button
            type="button"
            disabled={reminderBusy || busy}
            onClick={() => void enqueueRemindersNow()}
            className="trc-btn-quiet min-h-10 px-4 text-xs disabled:opacity-50"
          >
            {reminderBusy ? "Checking reminders…" : "Enqueue due reminders"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void retryTransient()}
            className="trc-btn-quiet min-h-10 px-4 text-xs disabled:opacity-50"
          >
            Retry transient failures
          </button>
        </div>

        {lastWorkerRun ? (
          <div className="trc-row text-xs text-zinc-200">
            Last run at {lastWorkerRun.ranAt}: claimed{" "}
            <strong className="text-amber-200">{lastWorkerRun.claimed}</strong>
            {Object.keys(lastWorkerRun.tally).length > 0
              ? ` · ${Object.entries(lastWorkerRun.tally)
                  .map(([k, v]) => `${k}=${v}`)
                  .join(", ")}`
              : " (queue empty or gated)"}
          </div>
        ) : null}

        {readinessError ? (
          <StatusBanner tone="warning" title="Readiness notice" message={readinessError} />
        ) : null}

        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-3.5 space-y-2">
            <p className="trc-eyebrow">Host provider env</p>
            <div className="flex flex-wrap gap-1.5">
              {readinessPill(envReadiness?.serviceRoleConfigured, "Service role")}
              {readinessPill(envReadiness?.workerSecretConfigured, "Worker secret")}
              {readinessPill(envReadiness?.otpPepperConfigured, "OTP pepper")}
              {readinessPill(envReadiness?.whatsappConfigured, "WhatsApp")}
              {readinessPill(envReadiness?.smsTermiiConfigured, "SMS Termii")}
              {readinessPill(envReadiness?.smsAfricasTalkingConfigured, "SMS AT")}
              {readinessPill(envReadiness?.emailResendConfigured, "Resend email")}
              {readinessPill(envReadiness?.webPushServerConfigured, "Web Push VAPID")}
              {readinessPill(envReadiness?.webPushClientKeyMatches, "VAPID key match")}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-3.5 space-y-2">
            <p className="trc-eyebrow">Database scheduler &amp; Vault</p>
            <div className="flex flex-wrap gap-1.5">
              {readinessPill(schedulerStatus?.pg_cron, "pg_cron")}
              {readinessPill(schedulerStatus?.pg_net, "pg_net")}
              {readinessPill(schedulerStatus?.vault_secret_present, "Vault worker secret")}
              {readinessPill(schedulerStatus?.worker_url_set, "worker_url set")}
              {(schedulerStatus?.jobs || []).map((job) =>
                readinessPill(job.active, `${job.jobname} (${job.schedule})`)
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Delivery Picture */}
      <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4">
        <div>
          <p className="trc-eyebrow">Queue</p>
          <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">Delivery picture</h2>
        </div>
        {counts.length === 0 ? (
          <EmptyState
            variant="inline"
            eyebrow="Queue"
            title="No messages in this filter"
            description="Queued, accepted, delivered, or failed rows matching your filter will appear here."
          />
        ) : (
          <ul className="trc-hairline-list">
            {counts.map(([status, total]) => (
              <li key={status} className="trc-hairline-item flex items-center justify-between gap-3 px-1">
                <p className="trc-eyebrow">{status === "sent" ? "accepted (provider)" : status}</p>
                <p
                  className={`font-display text-2xl font-bold tabular-nums ${
                    status === "failed" || status === "suppressed" ? "text-rose-400" : "text-[var(--trc-ink)]"
                  }`}
                >
                  {total}
                </p>
              </li>
            ))}
          </ul>
        )}
        <ul className="trc-hairline-list border-t border-[var(--trc-border)] pt-2">
          <li className="trc-hairline-item flex items-center justify-between gap-3 px-1">
            <p className="trc-eyebrow">Due now (ready to claim)</p>
            <p className="font-display text-2xl font-bold tabular-nums text-[var(--trc-blue)]">
              {overview.due_now ?? 0}
            </p>
          </li>
          <li className="trc-hairline-item flex items-center justify-between gap-3 px-1">
            <p className="trc-eyebrow">Stuck processing (expired lock)</p>
            <p
              className={`font-display text-2xl font-bold tabular-nums ${
                (overview.stuck_processing ?? 0) > 0 ? "text-rose-400" : "text-[var(--trc-ink)]"
              }`}
            >
              {overview.stuck_processing ?? 0}
            </p>
          </li>
          <li className="trc-hairline-item flex items-center justify-between gap-3 px-1">
            <p className="trc-eyebrow">Provider accepted</p>
            <p className="font-display text-2xl font-bold tabular-nums text-[var(--trc-ink)]">{truth.accepted}</p>
          </li>
          <li className="trc-hairline-item flex items-center justify-between gap-3 px-1">
            <p className="trc-eyebrow">Delivered (callback)</p>
            <p className="font-display text-2xl font-bold tabular-nums text-[var(--trc-mint)]">{truth.delivered}</p>
          </li>
          <li className="trc-hairline-item flex items-center justify-between gap-3 px-1">
            <p className="trc-eyebrow">Terminal failed / suppressed</p>
            <p className="font-display text-2xl font-bold tabular-nums text-rose-400">
              {truth.terminalFailures}
            </p>
          </li>
          <li className="trc-hairline-item flex items-center justify-between gap-3 px-1">
            <p className="trc-eyebrow">Pending (incl. backoff)</p>
            <p className="font-display text-2xl font-bold tabular-nums text-[var(--trc-ink)]">{truth.pending}</p>
          </li>
          <li className="trc-hairline-item flex items-center justify-between gap-3 px-1">
            <p className="trc-eyebrow">Test mode</p>
            <p className="font-display text-2xl font-bold text-[var(--trc-ink)]">
              {overview.test_mode === false ? "Off" : "On"}
            </p>
          </li>
          <li className="trc-row flex items-center justify-between gap-3">
            <p className="trc-eyebrow">Budget today</p>
            <p className="font-display text-2xl font-bold tabular-nums text-[var(--trc-ink)]">
              {overview.spent_today_minor ?? 0}/{overview.daily_budget_minor ?? 0}
            </p>
          </li>
          <li className="trc-row flex items-center justify-between gap-3">
            <p className="trc-eyebrow">Per member / day</p>
            <p className="font-display text-2xl font-bold tabular-nums text-[var(--trc-ink)]">
              {overview.max_per_user_per_day ?? 0}
            </p>
          </li>
        </ul>

        {(overview.top_errors || []).length > 0 ? (
          <div className="space-y-2 border-t border-white/10 pt-3">
            <p className="trc-eyebrow">Top failure &amp; suppression reasons</p>
            <ul className="space-y-1 text-xs">
              {(overview.top_errors || []).map((errRow) => (
                <li
                  key={errRow.error}
                  className="trc-row flex items-center justify-between gap-3 text-rose-200/90"
                >
                  <span className="truncate">{errRow.error}</span>
                  <span className="shrink-0 font-mono font-bold tabular-nums">{errRow.count}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <p className="text-xs text-zinc-500">{failureVisibilityNote(overview.counts)}</p>
        <p className="text-xs text-zinc-500">
          Quiet hours {String(overview.quiet_start || "").slice(0, 5)}–{String(overview.quiet_end || "").slice(0, 5)}{" "}
          {overview.quiet_timezone || "Africa/Lagos"}. Allowlist size {overview.allowlist_count ?? 0}. Legacy
          campaign-delivery count {overview.campaign_delivery ?? 0} mixes accepted with delivered and is not a
          delivery receipt. Status sent means provider acceptance only. Delivered and read come from verified
          callbacks. Contact details are never loaded here.
        </p>
      </section>

      {/* Sanitized Outbox & Failure Inspector */}
      <section
        className="trc-card space-y-4 rounded-3xl p-5 sm:p-6"
        aria-label="Outbox and failure inspector"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="trc-eyebrow">Inspector</p>
            <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">
              Outbox &amp; failure inspector
            </h2>
            <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">
              Inspect recent sanitized outbox rows without exposing member phone numbers or emails.
              Requeue checks active opt-in consent before resetting a row to pending.
            </p>
          </div>
          <button
            type="button"
            disabled={outboxLoading}
            onClick={() => void loadOutbox()}
            className="trc-btn-quiet text-xs"
          >
            {outboxLoading ? "Loading…" : "Reload outbox"}
          </button>
        </div>

        <div className="grid gap-2 sm:grid-cols-4">
          <select
            aria-label="Outbox status filter"
            value={outboxStatus}
            onChange={(e) => {
              setOutboxStatus(e.target.value);
              void loadOutbox({ status: e.target.value });
            }}
            className="trc-field text-xs"
          >
            <option value="">All statuses</option>
            {OUTBOX_STATUSES.map((st) => (
              <option key={st} value={st}>
                {st}
              </option>
            ))}
          </select>
          <select
            aria-label="Outbox channel filter"
            value={outboxChannel}
            onChange={(e) => {
              setOutboxChannel(e.target.value);
              void loadOutbox({ channel: e.target.value });
            }}
            className="trc-field text-xs"
          >
            <option value="">All channels</option>
            {CHANNELS.map((ch) => (
              <option key={ch} value={ch}>
                {ch}
              </option>
            ))}
          </select>
          <select
            aria-label="Outbox event filter"
            value={outboxEvent}
            onChange={(e) => {
              setOutboxEvent(e.target.value);
              void loadOutbox({ event: e.target.value });
            }}
            className="trc-field text-xs"
          >
            <option value="">All events</option>
            {FILTER_EVENTS.map((ev) => (
              <option key={ev} value={ev}>
                {ev}
              </option>
            ))}
          </select>
          <label className="trc-row flex items-center gap-2 text-xs text-zinc-200">
            <input
              type="checkbox"
              checked={outboxTestOnly}
              onChange={(e) => {
                setOutboxTestOnly(e.target.checked);
                void loadOutbox({ testOnly: e.target.checked });
              }}
              className="accent-amber-400"
            />
            Test rows only
          </label>
        </div>

        {outboxLoading ? (
          <LoadingSkeleton rows={3} />
        ) : outboxRows.length === 0 ? (
          <EmptyState
            eyebrow="Outbox"
            title="No outbox rows match this filter"
            description="Adjust status, channel, or event filters above to inspect other delivery states."
          />
        ) : (
          <ul className="space-y-2 text-xs">
            {outboxRows.map((row) => {
              const canRequeue =
                row.status === "failed" ||
                row.status === "suppressed" ||
                row.status === "pending" ||
                row.status === "processing";
              return (
                <li
                  key={row.id}
                  className="trc-row flex flex-wrap items-start justify-between gap-3"
                >
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          row.status === "failed" || row.status === "suppressed"
                            ? "bg-rose-500/20 text-rose-200"
                            : row.status === "sent" ||
                                row.status === "delivered" ||
                                row.status === "read"
                              ? "bg-emerald-500/15 text-emerald-200"
                              : "bg-amber-500/20 text-amber-200"
                        }`}
                      >
                        {row.status}
                      </span>
                      <span className="font-semibold text-zinc-100">
                        {row.event_type} · {row.channel}
                      </span>
                      <span className="text-zinc-400">
                        → {row.recipient_username ? `@${row.recipient_username}` : row.recipient_user_id.slice(0, 8)}
                      </span>
                      {row.is_test ? (
                        <span className="rounded border border-sky-400/40 px-1.5 py-0.5 text-[10px] text-sky-200">
                          TEST
                        </span>
                      ) : null}
                    </div>
                    <p className="text-zinc-400">
                      attempts {row.attempt_count}
                      {row.permanent_failure ? " · permanent" : ""}
                      {row.provider_status ? ` · provider: ${row.provider_status}` : ""}
                      {" · "}
                      {new Date(row.created_at).toLocaleString()}
                    </p>
                    {row.last_error ? (
                      <p className="text-rose-200/90">Error: {row.last_error}</p>
                    ) : null}
                  </div>
                  {canRequeue ? (
                    <button
                      type="button"
                      disabled={requeueBusyId === row.id}
                      onClick={() => void requeueMessage(row.id)}
                      className="trc-btn-quiet !min-h-0 shrink-0 px-3 py-1.5 text-[11px] disabled:opacity-50"
                    >
                      {requeueBusyId === row.id ? "Requeuing…" : "Requeue"}
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Safeguards & Rate Card */}
      <form
        className="trc-card space-y-4 rounded-3xl p-5 sm:p-6"
        onSubmit={(event) => void saveOperations(event)}
      >
        <div>
          <p className="trc-eyebrow">Controls</p>
          <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">Safeguards &amp; rate card</h2>
        </div>
        <label className="trc-row flex items-center gap-2 text-xs text-zinc-200">
          <input
            type="checkbox"
            checked={testMode}
            onChange={(event) => setTestMode(event.target.checked)}
            className="accent-amber-400"
          />
          Test mode. Real audience delivery stays blocked while this is on.
        </label>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className="text-xs text-zinc-400">
            Daily budget (minor units)
            <input
              value={budget}
              onChange={(event) => setBudget(event.target.value)}
              inputMode="numeric"
              placeholder="Daily budget in minor units"
              className="mt-1 w-full trc-field"
            />
          </label>
          <label className="text-xs text-zinc-400">
            Max messages per member / day
            <input
              value={perUser}
              onChange={(event) => setPerUser(event.target.value)}
              inputMode="numeric"
              placeholder="Max messages per member per day"
              className="mt-1 w-full trc-field"
            />
          </label>
          <label className="text-xs text-zinc-400">
            Quiet start (HH:MM)
            <input
              type="time"
              value={quietStart}
              onChange={(event) => setQuietStart(event.target.value)}
              className="mt-1 w-full trc-field"
            />
          </label>
          <label className="text-xs text-zinc-400">
            Quiet end (HH:MM)
            <input
              type="time"
              value={quietEnd}
              onChange={(event) => setQuietEnd(event.target.value)}
              className="mt-1 w-full trc-field"
            />
          </label>
          <label className="text-xs text-zinc-400 sm:col-span-2">
            Quiet timezone (IANA)
            <input
              value={quietTimezone}
              onChange={(event) => setQuietTimezone(event.target.value)}
              placeholder="Africa/Lagos"
              className="mt-1 w-full trc-field"
            />
          </label>
          <label className="text-xs text-zinc-400 sm:col-span-2">
            Worker webhook URL (leave blank to clear)
            <input
              value={workerUrl}
              onChange={(event) => setWorkerUrl(event.target.value)}
              placeholder="https://theremnantclan.com/api/communications/worker"
              className="mt-1 w-full trc-field"
            />
          </label>
          <div className="space-y-1 sm:col-span-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="comm-allowlist-input" className="text-xs text-zinc-400">
                Test allowlist user UUIDs (comma separated; leave blank to clear)
              </label>
              {viewerUserId ? (
                <button
                  type="button"
                  onClick={addSelfToAllowlist}
                  className="text-[11px] font-semibold text-amber-300 hover:underline"
                >
                  + Add my user ID
                </button>
              ) : null}
            </div>
            <input
              id="comm-allowlist-input"
              value={allowlist}
              onChange={(event) => setAllowlist(event.target.value)}
              placeholder="Allowlist user ids, comma separated"
              className="w-full trc-field"
            />
          </div>
        </div>

        {/* Rate Card Overview */}
        <div className="space-y-2 border-t border-white/10 pt-3">
          <p className="trc-eyebrow">Configured paid-channel rate card (minor units)</p>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs text-zinc-300">
              <thead>
                <tr className="border-b border-white/10 text-zinc-500">
                  <th className="py-1.5 pr-3">Channel</th>
                  {RATE_CATEGORIES.map((cat) => (
                    <th key={cat} className="py-1.5 pr-3">
                      {cat}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {PAID_CHANNELS.map((ch) => (
                  <tr key={ch} className="border-b border-white/5">
                    <td className="py-1.5 pr-3 font-semibold text-zinc-100">{ch}</td>
                    {RATE_CATEGORIES.map((cat) => {
                      const val = rateCardMap.get(`${ch}:${cat}`);
                      return (
                        <td key={cat} className="py-1.5 pr-3 font-mono tabular-nums">
                          {val !== undefined ? val : <span className="text-zinc-500">unset</span>}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <select
              aria-label="Rate card channel"
              value={rateChannel}
              onChange={(event) => setRateChannel(event.target.value)}
              className="trc-field"
            >
              <option value="sms">sms</option>
              <option value="whatsapp">whatsapp</option>
              <option value="email">email</option>
            </select>
            <select
              aria-label="Rate card category"
              value={rateCategory}
              onChange={(event) => setRateCategory(event.target.value)}
              className="trc-field"
            >
              <option value="competition_raffle">competition_raffle</option>
              <option value="live_alerts">live_alerts</option>
              <option value="sponsor_marketing">sponsor_marketing</option>
            </select>
            <input
              aria-label="Rate card cost in minor units"
              value={rateCost}
              onChange={(event) => setRateCost(event.target.value)}
              inputMode="numeric"
              placeholder="Set cost in minor units"
              className="trc-field"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="trc-gold-btn rounded-xl px-4 text-xs disabled:opacity-50"
        >
          Save safeguards and register scheduler
        </button>
      </form>

      {/* Filters */}
      <form
        className="trc-card space-y-4 rounded-3xl p-5 sm:p-6"
        onSubmit={(event) => {
          event.preventDefault();
          void refresh();
        }}
      >
        <div>
          <p className="trc-eyebrow">Ledger</p>
          <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">Filters</h2>
        </div>
        <div className="grid gap-2 sm:grid-cols-5">
          <select
            aria-label="Filter channel"
            value={filterChannel}
            onChange={(e) => setFilterChannel(e.target.value)}
            className="trc-field"
          >
            <option value="">All channels</option>
            {CHANNELS.map((channel) => (
              <option key={channel} value={channel}>
                {channel}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter event"
            value={filterEvent}
            onChange={(e) => setFilterEvent(e.target.value)}
            className="trc-field"
          >
            <option value="">All events</option>
            {FILTER_EVENTS.map((event) => (
              <option key={event} value={event}>
                {event}
              </option>
            ))}
          </select>
          <input
            aria-label="Filter context id"
            value={filterContext}
            onChange={(e) => setFilterContext(e.target.value)}
            placeholder="Campaign or context id"
            className="trc-field"
          />
          <input
            aria-label="Filter from date"
            type="date"
            value={filterFrom}
            onChange={(e) => setFilterFrom(e.target.value)}
            className="trc-field"
          />
          <input
            aria-label="Filter to date (inclusive)"
            type="date"
            value={filterTo}
            onChange={(e) => setFilterTo(e.target.value)}
            className="trc-field"
          />
          <button type="submit" className="trc-btn-quiet w-full sm:col-span-5">
            Apply filters
          </button>
        </div>
      </form>

      {/* Campaign Builder */}
      <form
        className="trc-card space-y-4 rounded-3xl p-5 sm:p-6"
        onSubmit={(event) => {
          event.preventDefault();
          void queueReal();
        }}
      >
        <div>
          <p className="trc-eyebrow">Compose</p>
          <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">Campaign builder</h2>
        </div>
        <p className="text-xs text-zinc-400">
          Dry run does not queue. Test delivery goes only to the administrator allowlist. A real
          queue is refused while test mode is on.
        </p>
        <select
          aria-label="Broadcast event type"
          value={eventType}
          onChange={(e) => setEventType(e.target.value as (typeof BUILDER_EVENTS)[number])}
          className="trc-field"
        >
          {BUILDER_EVENTS.map((event) => (
            <option key={event} value={event}>
              {event}
            </option>
          ))}
        </select>
        <input
          required
          value={contextId}
          onChange={(e) => setContextId(e.target.value)}
          placeholder="Host, affiliate, event, draw, or campaign id"
          className="trc-field"
        />
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title"
          className="trc-field"
        />
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="/live, /battles, /raffle, or an approved https link"
          className="trc-field"
        />
        <input
          type="datetime-local"
          value={schedule}
          onChange={(e) => setSchedule(e.target.value)}
          className="trc-field"
        />
        <div className="flex flex-wrap gap-3 text-xs text-zinc-200">
          {CHANNELS.map((channel) => (
            <label key={channel} className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={channels.includes(channel)}
                onChange={(e) =>
                  setChannels((prev) =>
                    e.target.checked ? [...prev, channel] : prev.filter((item) => item !== channel)
                  )
                }
                className="accent-amber-400"
              />
              {channel}
            </label>
          ))}
        </div>
        <p className="trc-row text-xs text-zinc-300">
          Approved template {templateKey || "none"}. Preview: {preview}
        </p>
        <label className="trc-row flex items-center gap-2 text-xs text-zinc-200">
          <input
            type="checkbox"
            checked={confirm}
            onChange={(e) => setConfirm(e.target.checked)}
            className="accent-amber-400"
          />
          I confirm a real audience queue. Test mode on the server can still refuse it.
        </label>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void dryRun()}
            className="trc-btn-quiet disabled:opacity-50"
          >
            Dry run
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void testDeliver()}
            className="trc-btn-quiet disabled:opacity-50"
          >
            Send to allowlist
          </button>
          <button
            type="submit"
            disabled={busy}
            className="trc-gold-btn rounded-xl px-4 text-xs disabled:opacity-50"
          >
            Queue eligible members
          </button>
          {confirmCancelQueued ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void cancelQueued()}
                className="rounded-xl border border-rose-500/50 bg-rose-500/20 px-4 py-2 text-xs font-bold text-rose-200 disabled:opacity-50"
              >
                Confirm cancel pending ({filterEvent || eventType})
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmCancelQueued(false)}
                className="trc-btn-quiet disabled:opacity-50"
              >
                Keep pending
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => setConfirmCancelQueued(true)}
              className="trc-btn-quiet border-rose-400/40 text-rose-400 disabled:opacity-50"
            >
              Cancel pending
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
