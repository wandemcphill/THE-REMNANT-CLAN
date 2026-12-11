"use client";

import { useMemo, useState } from "react";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { createClient } from "@/lib/supabase/client";
import { renderTemplate, templateForEvent, TEMPLATES } from "@/lib/communications/templates";
import { failureVisibilityNote } from "@/lib/communications/retry-policy";
import { deliveryTruthFromCounts } from "@/lib/communications/write-result";
import { feedbackTone } from "@/lib/ui/feedback-tone";

const EVENTS = [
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
  "affiliate_live",
  "session_reminder",
  "sponsor_campaign_active",
] as const;

const CHANNELS = ["in_app", "push", "whatsapp", "sms", "email"] as const;

export type CommOverview = {
  counts?: Record<string, number>;
  test_mode?: boolean;
  daily_budget_minor?: number;
  spent_today_minor?: number;
  max_per_user_per_day?: number;
  quiet_start?: string;
  quiet_end?: string;
  quiet_timezone?: string;
  allowlist_count?: number;
  campaign_delivery?: number;
};

export function CommunicationsHubClient({ initial }: { initial: CommOverview }) {
  const [overview, setOverview] = useState(initial);
  const [eventType, setEventType] = useState<(typeof EVENTS)[number]>("host_live");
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
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [testMode, setTestMode] = useState(initial.test_mode !== false);
  const [budget, setBudget] = useState(String(initial.daily_budget_minor ?? 0));
  const [perUser, setPerUser] = useState(String(initial.max_per_user_per_day ?? 3));
  const [workerUrl, setWorkerUrl] = useState("");
  const [allowlist, setAllowlist] = useState("");
  const [rateChannel, setRateChannel] = useState("sms");
  const [rateCategory, setRateCategory] = useState("competition_raffle");
  const [rateCost, setRateCost] = useState("");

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
      p_context_id: filterContext || null,
      p_from: filterFrom ? new Date(filterFrom).toISOString() : null,
      p_to: filterTo ? new Date(filterTo).toISOString() : null,
    };
  }

  async function refresh() {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_comm_admin_overview", filterArgs());
    if (error) {
      setMsg(error.message);
      return;
    }
    setOverview((data || {}) as CommOverview);
  }

  async function dryRun() {
    setBusy(true);
    setMsg(null);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_comm_dry_run", {
      p_event_type: eventType,
      p_context_id: contextId,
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
      p_context_id: contextId,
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
        ? `Test delivery considered ${data.considered ?? 0} allowlist rows. Real audience was not used.`
        : data?.reason || "Test delivery did not queue."
    );
    await refresh();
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
      p_context_id: contextId,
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
    await refresh();
  }

  async function cancelQueued() {
    setBusy(true);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_comm_cancel_pending", {
      p_event_type: filterEvent || eventType,
      p_context_id: filterContext || contextId || null,
    });
    setBusy(false);
    setMsg(error ? error.message : `Cancelled ${data?.cancelled ?? 0} pending messages.`);
    await refresh();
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
    };
    if (workerUrl.trim()) patch.worker_url = workerUrl.trim();
    if (allowlist.trim()) patch.test_allowlist = ids;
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
    const { data: scheduler, error: schedulerError } = await supabase.rpc("trc_comm_install_scheduler");
    const installed = scheduler as { installed?: boolean; reason?: string } | null;
    setBusy(false);
    if (schedulerError || installed?.installed === false) {
      setMsg(
        schedulerError?.message ||
          installed?.reason ||
          "Safeguards saved. The scheduler was not registered."
      );
    } else {
      setMsg("Safeguards saved. The scheduler registered its jobs.");
    }
    await refresh();
  }

  async function retryTransient() {
    setBusy(true);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_comm_retry_transient", {
      p_event_type: filterEvent || null,
    });
    setBusy(false);
    setMsg(error ? error.message : `Requeued ${data?.requeued ?? 0} transient failures.`);
    await refresh();
  }

  const counts = Object.entries(overview.counts || {});
  const truth = deliveryTruthFromCounts(overview.counts);

  return (
    <div className="space-y-6">
      {msg ? <StatusBanner tone={feedbackTone(msg)} message={msg} /> : null}
      <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div>
          <p className="trc-eyebrow">Queue</p>
          <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Delivery picture</h2>
        </div>
        {counts.length === 0 ? (
          <EmptyState
            eyebrow="Queue"
            title="No messages in this filter"
            description="Queued, accepted, delivered, or failed rows matching your filter will appear here."
          />
        ) : (
          <ul>
            {counts.map(([status, total]) => (
              <li key={status} className="trc-row flex items-center justify-between gap-3">
                <p className="trc-eyebrow">{status === "sent" ? "accepted (provider)" : status}</p>
                <p
                  className={`font-display text-2xl font-bold tabular-nums ${
                    status === "failed" || status === "suppressed" ? "text-rose-200" : "text-zinc-50"
                  }`}
                >
                  {total}
                </p>
              </li>
            ))}
          </ul>
        )}
        <ul>
          <li className="trc-row flex items-center justify-between gap-3">
            <p className="trc-eyebrow">Provider accepted</p>
            <p className="font-display text-2xl font-bold tabular-nums text-zinc-50">{truth.accepted}</p>
          </li>
          <li className="trc-row flex items-center justify-between gap-3">
            <p className="trc-eyebrow">Delivered (callback)</p>
            <p className="font-display text-2xl font-bold tabular-nums text-zinc-50">{truth.delivered}</p>
          </li>
          <li className="trc-row flex items-center justify-between gap-3">
            <p className="trc-eyebrow">Terminal failed / suppressed</p>
            <p className="font-display text-2xl font-bold tabular-nums text-rose-200">
              {truth.terminalFailures}
            </p>
          </li>
          <li className="trc-row flex items-center justify-between gap-3">
            <p className="trc-eyebrow">Pending (incl. backoff)</p>
            <p className="font-display text-2xl font-bold tabular-nums text-zinc-50">{truth.pending}</p>
          </li>
          <li className="trc-row flex items-center justify-between gap-3">
            <p className="trc-eyebrow">Test mode</p>
            <p className="font-display text-2xl font-bold text-zinc-50">{overview.test_mode === false ? "Off" : "On"}</p>
          </li>
          <li className="trc-row flex items-center justify-between gap-3">
            <p className="trc-eyebrow">Budget today</p>
            <p className="font-display text-2xl font-bold tabular-nums text-zinc-50">
              {overview.spent_today_minor ?? 0}/{overview.daily_budget_minor ?? 0}
            </p>
          </li>
          <li className="trc-row flex items-center justify-between gap-3">
            <p className="trc-eyebrow">Per member / day</p>
            <p className="font-display text-2xl font-bold tabular-nums text-zinc-50">{overview.max_per_user_per_day ?? 0}</p>
          </li>
        </ul>
        <p className="text-xs text-zinc-500">{failureVisibilityNote(overview.counts)}</p>
        <p className="text-xs text-zinc-500">
          Quiet hours {String(overview.quiet_start || "").slice(0, 5)}–{String(overview.quiet_end || "").slice(0, 5)}{" "}
          {overview.quiet_timezone || "Africa/Lagos"}. Allowlist size {overview.allowlist_count ?? 0}. Legacy
          campaign-delivery count {overview.campaign_delivery ?? 0} mixes accepted with delivered and is not a
          delivery receipt. Status sent means provider acceptance only. Delivered and read come from verified
          callbacks. Contact details are not loaded here. Test mode stays on until an administrator turns it off
          here. Paid channels stay queued until this screen has a rate and a daily budget. No price is assumed.
        </p>
      </section>

      <form className="trc-card space-y-4 rounded-3xl p-5 sm:p-6" onSubmit={(event) => void saveOperations(event)}>
        <div>
          <p className="trc-eyebrow">Controls</p>
          <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Safeguards</h2>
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
          <input value={budget} onChange={(event) => setBudget(event.target.value)} inputMode="numeric" placeholder="Daily budget in minor units" className="trc-field" />
          <input value={perUser} onChange={(event) => setPerUser(event.target.value)} inputMode="numeric" placeholder="Max messages per member per day" className="trc-field" />
          <input value={workerUrl} onChange={(event) => setWorkerUrl(event.target.value)} placeholder="https://app.example/api/communications/worker" className="trc-field sm:col-span-2" />
          <input value={allowlist} onChange={(event) => setAllowlist(event.target.value)} placeholder="Allowlist user ids, comma separated" className="trc-field sm:col-span-2" />
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          <select value={rateChannel} onChange={(event) => setRateChannel(event.target.value)} className="trc-field">
            <option value="sms">sms</option>
            <option value="whatsapp">whatsapp</option>
            <option value="email">email</option>
          </select>
          <select value={rateCategory} onChange={(event) => setRateCategory(event.target.value)} className="trc-field">
            <option value="competition_raffle">competition_raffle</option>
            <option value="live_alerts">live_alerts</option>
            <option value="sponsor_marketing">sponsor_marketing</option>
          </select>
          <input value={rateCost} onChange={(event) => setRateCost(event.target.value)} inputMode="numeric" placeholder="Cost in minor units" className="trc-field" />
        </div>
        <button type="submit" disabled={busy} className="trc-gold-btn rounded-xl px-4 text-xs disabled:opacity-50">
          Save safeguards and register scheduler
        </button>
      </form>

      <form
        className="trc-card space-y-4 rounded-3xl p-5 sm:p-6"
        onSubmit={(event) => {
          event.preventDefault();
          void refresh();
        }}
      >
        <div>
          <p className="trc-eyebrow">Ledger</p>
          <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Filters</h2>
        </div>
        <div className="grid gap-2 sm:grid-cols-5">
          <select value={filterChannel} onChange={(e) => setFilterChannel(e.target.value)} className="trc-field">
            <option value="">All channels</option>
            {CHANNELS.map((channel) => (
              <option key={channel} value={channel}>{channel}</option>
            ))}
          </select>
          <select value={filterEvent} onChange={(e) => setFilterEvent(e.target.value)} className="trc-field">
            <option value="">All events</option>
            {EVENTS.map((event) => (
              <option key={event} value={event}>{event}</option>
            ))}
          </select>
          <input value={filterContext} onChange={(e) => setFilterContext(e.target.value)} placeholder="Campaign or context id" className="trc-field" />
          <input type="date" value={filterFrom} onChange={(e) => setFilterFrom(e.target.value)} className="trc-field" />
          <input type="date" value={filterTo} onChange={(e) => setFilterTo(e.target.value)} className="trc-field" />
          <button type="submit" className="trc-btn-quiet w-full sm:col-span-5">Apply filters</button>
        </div>
      </form>

      <form
        className="trc-card space-y-4 rounded-3xl p-5 sm:p-6"
        onSubmit={(event) => {
          event.preventDefault();
          void queueReal();
        }}
      >
        <div>
          <p className="trc-eyebrow">Compose</p>
          <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Campaign builder</h2>
        </div>
        <p className="text-xs text-zinc-400">
          Dry run does not queue. Test delivery goes only to the administrator allowlist. A real queue is refused while test mode is on.
        </p>
        <select value={eventType} onChange={(e) => setEventType(e.target.value as (typeof EVENTS)[number])} className="trc-field">
          {EVENTS.map((event) => (
            <option key={event} value={event}>{event}</option>
          ))}
        </select>
        <input required value={contextId} onChange={(e) => setContextId(e.target.value)} placeholder="Host, affiliate, event, draw, or campaign id" className="trc-field" />
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" className="trc-field" />
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="/live, /battles, /raffle, or an approved https link" className="trc-field" />
        <input type="datetime-local" value={schedule} onChange={(e) => setSchedule(e.target.value)} className="trc-field" />
        <div className="flex flex-wrap gap-3 text-xs text-zinc-200">
          {CHANNELS.map((channel) => (
            <label key={channel} className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={channels.includes(channel)}
                onChange={(e) =>
                  setChannels((prev) => (e.target.checked ? [...prev, channel] : prev.filter((item) => item !== channel)))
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
          <button type="button" disabled={busy} onClick={() => void dryRun()} className="trc-btn-quiet disabled:opacity-50">Dry run</button>
          <button type="button" disabled={busy} onClick={() => void testDeliver()} className="trc-btn-quiet disabled:opacity-50">Send to allowlist</button>
          <button type="submit" disabled={busy} className="trc-gold-btn rounded-xl px-4 text-xs disabled:opacity-50">Queue eligible members</button>
          <button type="button" disabled={busy} onClick={() => void cancelQueued()} className="trc-btn-quiet border-rose-400/40 text-rose-200 disabled:opacity-50">Cancel pending</button>
          <button type="button" disabled={busy} onClick={() => void retryTransient()} className="trc-btn-quiet disabled:opacity-50">Retry transient failures</button>
        </div>
      </form>
    </div>
  );
}
