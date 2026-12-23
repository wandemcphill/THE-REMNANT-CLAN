"use client";

import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Search, Ticket, Gift, Clock3, Users, Coins, ShieldCheck } from "lucide-react";
import { InlineAdultDeclaration } from "@/components/age/InlineAdultDeclaration";
import type { Profile } from "@/types/database";

type FreeGiveaway = {
  id: string; slug: string; title: string; description: string; sponsor_name: string;
  prize_pool: number; winner_count: number; prize_per_winner: number;
  status: string; draw_at: string | null; entries_count: number; sponsor_image_url?: string | null;
};
type PaidRaffle = {
  id: string; slug: string; title: string; description: string; prize_pool: number;
  winner_count: number; prize_per_winner: number; entry_fee: number;
  status: string; draw_at: string; entries_count: number;
};
type Props = {
  currentUser: Profile | null;
  freeGiveaways: FreeGiveaway[];
  paidRaffles: PaidRaffle[];
  freeEntryIds: string[];
  paidEntryIds: string[];
};

const money = (value: number) => new Intl.NumberFormat("en-NG", { maximumFractionDigits: 0 }).format(Number(value) || 0);
const dateLabel = (value: string | null) => value
  ? new Intl.DateTimeFormat("en-NG", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Lagos" }).format(new Date(value)) + " WAT"
  : "Draw date to be announced";

export function ActiveGiveawaysClient({ currentUser, freeGiveaways, paidRaffles, freeEntryIds, paidEntryIds }: Props) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState<"all" | "free" | "paid">("all");
  const [adultConfirmed, setAdultConfirmed] = useState(false);
  const markAdultConfirmed = useCallback(() => setAdultConfirmed(true), []);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const entries = useMemo(() => new Set([...freeEntryIds.map((id) => `free:${id}`), ...paidEntryIds.map((id) => `paid:${id}`)]), [freeEntryIds, paidEntryIds]);
  const cards = useMemo(() => {
    const combined = [
      ...freeGiveaways.filter((g) => g.status === "open").map((item) => ({ ...item, kind: "free" as const })),
      ...paidRaffles.filter((r) => r.status === "open").map((item) => ({ ...item, kind: "paid" as const })),
    ];
    const term = query.trim().toLowerCase();
    return combined.filter((item) => (kind === "all" || item.kind === kind) &&
      (!term || [item.title, item.description, item.kind === "free" ? item.sponsor_name : "TRC Platform"].some((v) => String(v || "").toLowerCase().includes(term))))
      .sort((a, b) => new Date(a.draw_at || 0).getTime() - new Date(b.draw_at || 0).getTime());
  }, [freeGiveaways, paidRaffles, query, kind]);

  async function join(id: string, type: "free" | "paid") {
    if (!currentUser) {
      router.push(`/auth?mode=register&next=${encodeURIComponent("/active-giveaways")}`);
      return;
    }
    if (!adultConfirmed) {
      setError("Confirm that you are 18 or older before joining.");
      return;
    }
    setBusyId(id); setError(""); setMessage("");
    try {
      const response = await fetch(type === "free" ? "/api/giveaways/enter" : "/api/platform-raffles/enter", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(type === "free" ? { giveawayId: id } : { raffleId: id }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.ok) throw new Error(payload.error || "Your entry could not be confirmed.");
      if (type === "paid") {
        setMessage(payload.entry?.already_entered
          ? "You already have your one entry for this raffle. No additional coins were debited."
          : `Entry confirmed. ${money(payload.entry?.entry_fee ?? 0)} TRC Coin has been debited. Your entry fee is separate from the prize pool.`);
      } else {
        setMessage(payload.entry?.already_entered ? "You already have your one entry for this giveaway." : "Your free entry is confirmed.");
      }
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Entry failed. Please try again.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <header className="rounded-3xl border border-white/10 bg-gradient-to-br from-[#14254a] to-[#081225] p-5 sm:p-7">
        <div className="inline-flex items-center gap-2 text-xs font-black uppercase tracking-[0.18em] text-sky-300">
          <Gift className="h-4 w-4" /> TRC Sponsored Events
        </div>
        <h1 className="mt-2 text-2xl font-black text-white sm:text-3xl">Active Giveaways &amp; Raffles</h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">
          Browse official sponsored giveaways and platform-sponsored raffles. Both free and paid draws require at least two distinct entrant accounts. Free giveaways cost nothing to enter. Paid raffles debit the stated TRC Coin entry fee once per account; entry fees do not increase the prize pool. If a paid raffle closes with fewer than two entrants, entry fees are refunded and the prize reserve returns to treasury.
        </p>
        <div className="mt-4 flex items-start gap-2 rounded-xl border border-amber-300/20 bg-amber-300/5 p-3 text-xs text-amber-100">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0" />
          <span>Only people aged 18 or older may enter. You must save your 18+ declaration before the Join button will accept an entry.</span>
        </div>
        <div className="mt-3">
          {currentUser ? (
            <InlineAdultDeclaration source="raffle" onConfirmed={markAdultConfirmed} />
          ) : (
            <p className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs leading-5 text-slate-300">
              Sign in or create a TRC account, then save your 18+ declaration before joining. You can browse active events without signing in.
            </p>
          )}
        </div>
      </header>

      {error ? <div role="alert" className="rounded-xl border border-rose-400/30 bg-rose-400/10 p-3 text-sm text-rose-200">{error}</div> : null}
      {message ? <div role="status" className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 p-3 text-sm text-emerald-200">{message}</div> : null}

      <section className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <label className="relative flex-1">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search giveaways, raffles or sponsors…" className="trc-field w-full pl-10" aria-label="Search active giveaways and raffles" />
          </label>
          <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)} className="trc-field sm:w-56" aria-label="Filter event type">
            <option value="all">All sponsored events</option>
            <option value="free">Free giveaways</option>
            <option value="paid">TRC Coin entry raffles</option>
          </select>
        </div>

        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>{cards.length} active event{cards.length === 1 ? "" : "s"}</span>
          <span>One entry per account</span>
        </div>

        {cards.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-8 text-center">
            <Ticket className="mx-auto h-8 w-8 text-slate-500" />
            <p className="mt-3 font-bold text-white">No matching active giveaways or raffles</p>
            <p className="mt-1 text-sm text-slate-400">Try another search or check back when a new sponsored event opens.</p>
          </div>
        ) : (
          <div className="grid gap-4 md:grid-cols-2">
            {cards.map((item) => {
              const joined = entries.has(`${item.kind}:${item.id}`);
              const paid = item.kind === "paid";
              return (
                <article key={item.id} className="overflow-hidden rounded-2xl border border-white/10 bg-[#0c1730] p-5 shadow-lg">
                  <div className="flex items-center justify-between gap-2">
                    <span className={`rounded-full px-3 py-1 text-[10px] font-black uppercase tracking-wider ${paid ? "bg-violet-400/15 text-violet-200" : "bg-emerald-400/15 text-emerald-200"}`}>
                      {paid ? "TRC Platform Raffle" : "Sponsored Giveaway"}
                    </span>
                    <span className="text-[10px] font-bold uppercase text-emerald-300">Active</span>
                  </div>
                  <h2 className="mt-4 text-xl font-black text-white">{item.title}</h2>
                  <p className="mt-1 min-h-10 text-sm leading-5 text-slate-300">{item.description || (paid ? "A platform-sponsored TRC Coin raffle." : "An official sponsored giveaway.")}</p>
                  <div className="mt-4 rounded-xl bg-white/[0.04] p-4">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total prize pool</div>
                    <div className="mt-1 text-2xl font-black text-amber-300">{money(item.prize_pool)} TRC</div>
                    <div className="mt-1 text-xs text-slate-300">Up to {item.winner_count} winner{item.winner_count === 1 ? "" : "s"} · {money(item.prize_per_winner)} TRC each</div>
                  </div>
                  <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                    <div className="rounded-lg border border-white/10 p-3">
                      <div className="flex items-center gap-1 text-slate-400"><Users className="h-3.5 w-3.5" /> Entrants</div>
                      <div className="mt-1 font-black text-white">{item.entries_count}</div>
                    </div>
                    <div className="rounded-lg border border-white/10 p-3">
                      <div className="flex items-center gap-1 text-slate-400"><Clock3 className="h-3.5 w-3.5" /> Draw time</div>
                      <div className="mt-1 font-bold text-white">{dateLabel(item.draw_at)}</div>
                    </div>
                  </div>
                  <div className="mt-3 text-xs text-slate-300">
                    {paid ? <span className="inline-flex items-center gap-1"><Coins className="h-3.5 w-3.5 text-amber-300" /> Entry requirement: <strong className="text-amber-200">{money(item.entry_fee)} TRC Coin</strong></span> : <span className="font-bold text-emerald-200">Free to enter</span>}
                    {paid ? <p className="mt-1 text-[11px] text-slate-400">Your entry fee is debited once and is not added to the prize pool. At least two distinct accounts must enter before the draw can proceed; otherwise all entry fees are refunded and the raffle is cancelled. One entry per account.</p> : <p className="mt-1 text-[11px] text-slate-400">Sponsored by {item.sponsor_name}.</p>}
                  </div>
                  <button type="button" disabled={busyId !== null || joined || (Boolean(currentUser) && !adultConfirmed)} onClick={() => void join(item.id, item.kind)} className="mt-5 min-h-11 w-full rounded-xl bg-blue-600 px-4 text-sm font-black text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50">
                    {busyId === item.id ? "Confirming entry…" : joined ? "Already entered" : !currentUser ? "Sign in to join" : !adultConfirmed ? "Confirm 18+ above to join" : "Join now"}
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
