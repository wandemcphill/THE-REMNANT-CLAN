"use client";

import { useMemo, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { renderTemplate, templateForEvent, TEMPLATES } from "@/lib/communications/templates";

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
    if (!error) await supabase.rpc("trc_comm_install_scheduler");
    setBusy(false);
    setMsg(error ? error.message : "Safeguards saved. The scheduler was asked to register its jobs.");
    if (!error) await refresh();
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

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        {counts.length === 0 ? (
          <div className="rounded-2xl border border-zinc-800 p-4 text-sm text-zinc-500">No messages in this filter.</div>
        ) : (
          counts.map(([status, total]) => (
            <div key={status} className="rounded-2xl border border-zinc-800 p-4">
              <p className="text-[11px] uppercase tracking-wide text-zinc-500">{status}</p>
              <p className="mt-1 font-serif text-2xl text-zinc-50">{total}</p>
            </div>
          ))
        )}
        <div className="rounded-2xl border border-zinc-800 p-4">
          <p className="text-[11px] uppercase tracking-wide text-zinc-500">Test mode</p>
          <p className="mt-1 font-serif text-2xl text-zinc-50">{overview.test_mode === false ? "Off" : "On"}</p>
        </div>
        <div className="rounded-2xl border border-zinc-800 p-4">
          <p className="text-[11px] uppercase tracking-wide text-zinc-500">Budget today</p>
          <p className="mt-1 font-serif text-2xl text-zinc-50">
            {overview.spent_today_minor ?? 0}/{overview.daily_budget_minor ?? 0}
          </p>
        </div>
        <div className="rounded-2xl border border-zinc-800 p-4">
          <p className="text-[11px] uppercase tracking-wide text-zinc-500">Per member / day</p>
          <p className="mt-1 font-serif text-2xl text-zinc-50">{overview.max_per_user_per_day ?? 0}</p>
        </div>
      </div>
      <p className="text-xs text-zinc-500">
        Quiet hours {String(overview.quiet_start || "").slice(0, 5)}–{String(overview.quiet_end || "").slice(0, 5)}{" "}
        {overview.quiet_timezone || "Africa/Lagos"}. Allowlist size {overview.allowlist_count ?? 0}. Campaign deliveries{" "}
        {overview.campaign_delivery ?? 0}. Accepted means the provider took the message. Delivered and read come from callbacks.
        Contact details are not loaded here. Test mode stays on until an administrator turns it off here.
        Paid channels stay queued until this screen has a rate and a daily budget. No price is assumed.
      </p>

      <form className="space-y-3 rounded-2xl border border-zinc-800 p-4" onSubmit={(event) => void saveOperations(event)}>
        <h2 className="font-serif text-xl text-zinc-50">Safeguards</h2>
        <label className="flex items-center gap-2 text-xs text-zinc-200">
          <input type="checkbox" checked={testMode} onChange={(event) => setTestMode(event.target.checked)} />
          Test mode. Real audience delivery stays blocked while this is on.
        </label>
        <div className="grid gap-2 sm:grid-cols-2">
          <input value={budget} onChange={(event) => setBudget(event.target.value)} inputMode="numeric" placeholder="Daily budget in minor units" className="rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm text-white" />
          <input value={perUser} onChange={(event) => setPerUser(event.target.value)} inputMode="numeric" placeholder="Max messages per member per day" className="rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm text-white" />
          <input value={workerUrl} onChange={(event) => setWorkerUrl(event.target.value)} placeholder="https://app.example/api/communications/worker" className="rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm text-white sm:col-span-2" />
          <input value={allowlist} onChange={(event) => setAllowlist(event.target.value)} placeholder="Allowlist user ids, comma separated" className="rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm text-white sm:col-span-2" />
        </div>
        <div className="grid gap-2 sm:grid-cols-3">
          <select value={rateChannel} onChange={(event) => setRateChannel(event.target.value)} className="rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm text-white">
            <option value="sms">sms</option>
            <option value="whatsapp">whatsapp</option>
            <option value="email">email</option>
          </select>
          <select value={rateCategory} onChange={(event) => setRateCategory(event.target.value)} className="rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm text-white">
            <option value="competition_raffle">competition_raffle</option>
            <option value="live_alerts">live_alerts</option>
            <option value="sponsor_marketing">sponsor_marketing</option>
          </select>
          <input value={rateCost} onChange={(event) => setRateCost(event.target.value)} inputMode="numeric" placeholder="Cost in minor units" className="rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm text-white" />
        </div>
        <button type="submit" disabled={busy} className="rounded-xl border border-amber-400/40 px-4 py-2 text-xs text-amber-200">
          Save safeguards and register scheduler
        </button>
      </form>

      <form
        className="grid gap-2 rounded-2xl border border-zinc-800 p-4 sm:grid-cols-5"
        onSubmit={(event) => {
          event.preventDefault();
          void refresh();
        }}
      >
        <select value={filterChannel} onChange={(e) => setFilterChannel(e.target.value)} className="rounded-xl border border-zinc-700 bg-black px-3 py-2 text-xs text-white">
          <option value="">All channels</option>
          {CHANNELS.map((channel) => (
            <option key={channel} value={channel}>{channel}</option>
          ))}
        </select>
        <select value={filterEvent} onChange={(e) => setFilterEvent(e.target.value)} className="rounded-xl border border-zinc-700 bg-black px-3 py-2 text-xs text-white">
          <option value="">All events</option>
          {EVENTS.map((event) => (
            <option key={event} value={event}>{event}</option>
          ))}
        </select>
        <input value={filterContext} onChange={(e) => setFilterContext(e.target.value)} placeholder="Campaign or context id" className="rounded-xl border border-zinc-700 bg-black px-3 py-2 text-xs text-white" />
        <input type="date" value={filterFrom} onChange={(e) => setFilterFrom(e.target.value)} className="rounded-xl border border-zinc-700 bg-black px-3 py-2 text-xs text-white" />
        <input type="date" value={filterTo} onChange={(e) => setFilterTo(e.target.value)} className="rounded-xl border border-zinc-700 bg-black px-3 py-2 text-xs text-white" />
        <button type="submit" className="rounded-xl border border-zinc-600 px-3 py-2 text-xs text-zinc-200 sm:col-span-5">Apply filters</button>
      </form>

      <form
        className="space-y-3 rounded-2xl border border-zinc-800 p-4"
        onSubmit={(event) => {
          event.preventDefault();
          void queueReal();
        }}
      >
        <h2 className="font-serif text-xl text-zinc-50">Campaign builder</h2>
        <p className="text-xs text-zinc-400">
          Dry run does not queue. Test delivery goes only to the administrator allowlist. A real queue is refused while test mode is on.
        </p>
        <select value={eventType} onChange={(e) => setEventType(e.target.value as (typeof EVENTS)[number])} className="w-full rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm text-white">
          {EVENTS.map((event) => (
            <option key={event} value={event}>{event}</option>
          ))}
        </select>
        <input required value={contextId} onChange={(e) => setContextId(e.target.value)} placeholder="Host, affiliate, event, draw, or campaign id" className="w-full rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm text-white" />
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title" className="w-full rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm text-white" />
        <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="/live, /battles, /raffle, or an approved https link" className="w-full rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm text-white" />
        <input type="datetime-local" value={schedule} onChange={(e) => setSchedule(e.target.value)} className="w-full rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm text-white" />
        <div className="flex flex-wrap gap-3 text-xs text-zinc-200">
          {CHANNELS.map((channel) => (
            <label key={channel} className="inline-flex items-center gap-2">
              <input
                type="checkbox"
                checked={channels.includes(channel)}
                onChange={(e) =>
                  setChannels((prev) => (e.target.checked ? [...prev, channel] : prev.filter((item) => item !== channel)))
                }
              />
              {channel}
            </label>
          ))}
        </div>
        <p className="rounded-xl border border-zinc-800 bg-black/40 p-3 text-xs text-zinc-300">
          Approved template {templateKey || "none"}. Preview: {preview}
        </p>
        <label className="flex items-center gap-2 text-xs text-zinc-200">
          <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
          I confirm a real audience queue. Test mode on the server can still refuse it.
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => void dryRun()} className="rounded-xl border border-zinc-600 px-4 py-2 text-xs text-zinc-200">Dry run</button>
          <button type="button" disabled={busy} onClick={() => void testDeliver()} className="rounded-xl border border-amber-400/40 px-4 py-2 text-xs text-amber-200">Send to allowlist</button>
          <button type="submit" disabled={busy} className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-black">Queue eligible members</button>
          <button type="button" disabled={busy} onClick={() => void cancelQueued()} className="rounded-xl border border-rose-400/40 px-4 py-2 text-xs text-rose-200">Cancel pending</button>
          <button type="button" disabled={busy} onClick={() => void retryTransient()} className="rounded-xl border border-zinc-600 px-4 py-2 text-xs text-zinc-200">Retry transient failures</button>
        </div>
        {msg ? <p className="text-xs text-zinc-300">{msg}</p> : null}
      </form>
    </div>
  );
}
