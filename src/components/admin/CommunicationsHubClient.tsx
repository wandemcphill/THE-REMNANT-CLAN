"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

const EVENTS = [
  "competition_published",
  "voting_open",
  "voting_closing",
  "voting_closed",
  "results_published",
  "raffle_open",
  "raffle_closing",
  "raffle_personal",
  "host_live",
  "affiliate_live",
  "session_reminder",
  "sponsor_campaign_active",
] as const;

export function CommunicationsHubClient({
  counts,
  testMode,
}: {
  counts: { status: string; total: number }[];
  testMode: boolean;
}) {
  const [eventType, setEventType] = useState<(typeof EVENTS)[number]>("host_live");
  const [contextId, setContextId] = useState("");
  const [title, setTitle] = useState("");
  const [url, setUrl] = useState("/live");
  const [confirm, setConfirm] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function queue(testOnly: boolean) {
    setBusy(true);
    setMsg(null);
    if (!testOnly && !confirm) {
      setBusy(false);
      setMsg("Confirm the bulk queue before sending it to eligible members.");
      return;
    }
    const supabase = createClient();
    const { data, error } = await supabase.rpc("trc_comm_fanout", {
      p_event_type: eventType,
      p_context_id: contextId,
      p_title: testOnly ? `[test] ${title || eventType}` : title || eventType,
      p_url: url,
    });
    setBusy(false);
    if (error) {
      setMsg(error.message);
      return;
    }
    setMsg(
      testOnly
        ? `Test queue considered ${data?.considered ?? 0} preference rows. Nothing is marked sent.`
        : `Queued ${data?.considered ?? 0} messages. Delivery still requires the dispatch job and provider credentials.`
    );
    setConfirm(false);
  }

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-3">
        {counts.map((row) => (
          <div key={row.status} className="rounded-2xl border border-zinc-800 p-4">
            <p className="text-[11px] uppercase tracking-wide text-zinc-500">{row.status}</p>
            <p className="mt-1 font-serif text-2xl text-zinc-50">{row.total}</p>
          </div>
        ))}
        <div className="rounded-2xl border border-zinc-800 p-4">
          <p className="text-[11px] uppercase tracking-wide text-zinc-500">Test mode</p>
          <p className="mt-1 font-serif text-2xl text-zinc-50">{testMode ? "On" : "Off"}</p>
        </div>
      </div>
      <form
        className="space-y-3 rounded-2xl border border-zinc-800 p-4"
        onSubmit={(e) => {
          e.preventDefault();
          void queue(false);
        }}
      >
        <h2 className="font-serif text-xl text-zinc-50">Queue a campaign</h2>
        <p className="text-xs text-zinc-400">
          Reach is limited to members who opted into the matching category and, for LIVE
          alerts, who follow that host or affiliate. Contact lists are not shown here.
        </p>
        <select
          value={eventType}
          onChange={(e) => setEventType(e.target.value as (typeof EVENTS)[number])}
          className="w-full rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm text-white"
        >
          {EVENTS.map((event) => (
            <option key={event} value={event}>
              {event}
            </option>
          ))}
        </select>
        <input
          required
          value={contextId}
          onChange={(e) => setContextId(e.target.value)}
          placeholder="Host, event, draw, or campaign id"
          className="w-full rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm text-white"
        />
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Title"
          className="w-full rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm text-white"
        />
        <input
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="/live or /battles"
          className="w-full rounded-xl border border-zinc-700 bg-black px-3 py-2 text-sm text-white"
        />
        <p className="text-xs text-zinc-500">
          Preview template: {eventType}. Sponsor events stay in the sponsor marketing category.
        </p>
        <label className="flex items-center gap-2 text-xs text-zinc-200">
          <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} />
          I confirm this bulk queue.
        </label>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => queue(true)}
            className="rounded-xl border border-zinc-600 px-4 py-2 text-xs text-zinc-200"
          >
            Queue test
          </button>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-semibold text-black"
          >
            Queue eligible members
          </button>
        </div>
        {msg ? <p className="text-xs text-zinc-300">{msg}</p> : null}
      </form>
    </div>
  );
}
