"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Coins, Ticket, PlusCircle } from "lucide-react";

type Raffle = {
  id: string; title: string; description: string; prize_pool: number;
  winner_count: number; prize_per_winner: number; entry_fee: number;
  status: string; draw_at: string; entries_count: number; seed_commit: string;
};
const fmt = (n: number | string) => new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 }).format(Number(n) || 0);
const localDate = (iso: string) => new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" }).format(new Date(iso)) + " WAT";

export function PlatformSponsoredRafflesAdmin({ initialRaffles, treasuryBalance }: { initialRaffles: Raffle[]; treasuryBalance: number | null }) {
  const router = useRouter();
  const raffles = initialRaffles;
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [pool, setPool] = useState("30000");
  const [winners, setWinners] = useState("3");
  const [entryFee, setEntryFee] = useState("100");
  const [drawAt, setDrawAt] = useState("");
  const [draftRequestSlug, setDraftRequestSlug] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const perWinner = Number(pool) > 0 && Number(winners) > 0 && Number(pool) % Number(winners) === 0
    ? Number(pool) / Number(winners) : 0;

  async function create(e: React.FormEvent) {
    e.preventDefault(); setError(""); setMessage("");
    const draw = new Date(drawAt);
    if (!title.trim() || !drawAt || Number.isNaN(draw.getTime()) || draw.getTime() <= Date.now()) {
      setError("Enter a title and a future draw date/time."); return;
    }
    if (!Number.isInteger(Number(pool)) || Number(pool) <= 0 || !perWinner) {
      setError("Prize pool must be a positive whole TRC amount that divides evenly across the winner count."); return;
    }
    if (!Number.isInteger(Number(winners)) || Number(winners) < 1 || Number(winners) > 100) {
      setError("Winner count must be between 1 and 100."); return;
    }
    if (!Number.isInteger(Number(entryFee)) || Number(entryFee) <= 0) {
      setError("Entry requirement must be a positive whole TRC amount."); return;
    }
    setBusy(true);
    const requestSlug = draftRequestSlug || `platform-raffle-${crypto.randomUUID()}`;
    if (!draftRequestSlug) setDraftRequestSlug(requestSlug);
    try {
      const { createClient } = await import("@/lib/supabase/client");
      const { data, error: rpcError } = await (createClient() as any).rpc("trc_platform_sponsored_raffle_create", {
        p_payload: { slug: requestSlug, title: title.trim(), description: description.trim(), prize_pool: Number(pool), winner_count: Number(winners), entry_fee: Number(entryFee), draw_at: draw.toISOString() },
      });
      if (rpcError) throw rpcError;
      setMessage(`Raffle published. ${fmt(data.prize_pool)} TRC prize pool, ${fmt(data.entry_fee)} TRC entry, ${data.winner_count} winner(s). Entry fees are held separately from prizes.`);
      setTitle(""); setDescription(""); setDrawAt(""); setDraftRequestSlug(`platform-raffle-${crypto.randomUUID()}`);
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not publish the raffle.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {error ? <div role="alert" className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-200">{error}</div> : null}
      {message ? <div role="status" className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-3 text-sm text-emerald-200">{message}</div> : null}

      <section className="rounded-2xl border border-white/10 bg-[#0b1730] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-black uppercase tracking-wider text-sky-300">Prize funding available</div>
            <div className="mt-1 text-2xl font-black text-white">{treasuryBalance == null ? "Checked when publishing" : `${fmt(treasuryBalance)} TRC`}</div>
            <p className="mt-1 text-xs text-slate-400">New raffle prize pools are reserved from the platform treasury before publication. The database verifies available funds at the moment of publishing.</p>
          </div>
          <Coins className="h-8 w-8 text-amber-300" />
        </div>
      </section>

      <form onSubmit={create} className="space-y-4 rounded-2xl border border-white/10 bg-[#0b1730] p-5">
        <div className="flex items-center gap-2 text-white"><PlusCircle className="h-5 w-5 text-sky-300" /><h2 className="text-lg font-black">Create platform-sponsored raffle</h2></div>
        <p className="text-xs leading-5 text-slate-400">Only clan administrators can publish these raffles. The platform funds the prize pool. Entrants pay the entry requirement from their Ordinary TRC Coin wallet; fees are kept in a separate ledger account and never added to the advertised prize pool. One entry per account.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs text-slate-300 sm:col-span-2">Raffle title
            <input required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} className="trc-field w-full" placeholder="e.g. Friday Night TRC Coin Raffle" />
          </label>
          <label className="space-y-1 text-xs text-slate-300 sm:col-span-2">Description
            <textarea value={description} onChange={(e) => setDescription(e.target.value)} className="trc-field min-h-20 w-full" placeholder="Explain the raffle and prize." />
          </label>
          <label className="space-y-1 text-xs text-slate-300">Total prize pool (TRC)
            <input required type="number" min="1" step="1" value={pool} onChange={(e) => setPool(e.target.value)} className="trc-field w-full" />
          </label>
          <label className="space-y-1 text-xs text-slate-300">Number of winners
            <input required type="number" min="1" max="100" step="1" value={winners} onChange={(e) => setWinners(e.target.value)} className="trc-field w-full" />
          </label>
          <label className="space-y-1 text-xs text-slate-300">Entry requirement (TRC Coin)
            <input required type="number" min="1" step="1" value={entryFee} onChange={(e) => setEntryFee(e.target.value)} className="trc-field w-full" />
          </label>
          <label className="space-y-1 text-xs text-slate-300">Scheduled draw date &amp; time (your local time)
            <input required type="datetime-local" value={drawAt} onChange={(e) => setDrawAt(e.target.value)} className="trc-field w-full" />
          </label>
        </div>
        <div className="rounded-xl border border-sky-300/20 bg-sky-300/5 p-3 text-xs text-sky-100">
          <div className="flex items-center gap-2 font-bold"><Ticket className="h-4 w-4" /> Prize split preview</div>
          <div className="mt-1">{perWinner ? `${fmt(winners)} winner(s) × ${fmt(perWinner)} TRC each = ${fmt(pool)} TRC` : "Choose a prize pool that divides evenly across the selected winners."}</div>
          <div className="mt-1 text-slate-300">At least two distinct entrants are required for a valid paid raffle draw. The system selects up to the configured winner count and never selects the same account twice. If fewer than two people enter by the cutoff, every entry fee is refunded and the full reserved prize pool returns to treasury. If two or more enter but fewer than the winner slots, only eligible entrants can win and unused prize shares return to treasury.</div>
        </div>
        <button type="submit" disabled={busy} className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-blue-600 px-5 text-sm font-black text-white disabled:opacity-50">
          <CalendarClock className="h-4 w-4" /> {busy ? "Publishing…" : "Publish sponsored raffle"}
        </button>
      </form>

      <section className="space-y-3">
        <h2 className="text-lg font-black text-white">Published platform-sponsored raffles</h2>
        {raffles.length === 0 ? <p className="rounded-xl border border-white/10 p-5 text-sm text-slate-400">No platform-sponsored raffles have been published yet.</p> : raffles.map((raffle) => (
          <article key={raffle.id} className="rounded-xl border border-white/10 bg-[#0b1730] p-4">
            <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="font-bold text-white">{raffle.title}</h3><span className="rounded-full bg-sky-300/10 px-3 py-1 text-[10px] font-black uppercase text-sky-200">{raffle.status}</span></div>
            <div className="mt-2 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
              <div><div className="text-slate-400">Prize pool</div><strong className="text-amber-200">{fmt(raffle.prize_pool)} TRC</strong></div>
              <div><div className="text-slate-400">Entry fee</div><strong className="text-white">{fmt(raffle.entry_fee)} TRC</strong></div>
              <div><div className="text-slate-400">Entrants</div><strong className="text-white">{raffle.entries_count}</strong></div>
              <div><div className="text-slate-400">Winners</div><strong className="text-white">{raffle.winner_count}</strong></div>
            </div>
            <p className="mt-2 text-xs text-slate-400">Draw: {localDate(raffle.draw_at)} · {fmt(raffle.prize_per_winner)} TRC per winner</p>
          </article>
        ))}
      </section>
    </div>
  );
}
