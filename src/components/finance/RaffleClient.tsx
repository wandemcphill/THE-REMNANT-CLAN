"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatTrcCoin } from "@/lib/finance/money";
import type { Profile } from "@/types/database";

const WEEKDAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

type Draw = {
  id: string;
  weekday: number;
  ticket_price: number | string;
  winner_count: number;
  draw_time_local: string;
  status: string;
  sales_close_at: string | null;
  gross_pool: number | string;
  prize_pool: number | string;
  config_frozen: boolean;
};

type Props = {
  currentUser: Profile | null;
  draws: Draw[];
  loadError: string | null;
  myTickets: Array<{ draw_id: string; count: number }>;
};

export function RaffleClient({ currentUser, draws, loadError, myTickets }: Props) {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [consent, setConsent] = useState(false);
  const [ageOk, setAgeOk] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function buy(draw: Draw) {
    if (!currentUser) {
      setMsg("Sign in required.");
      return;
    }
    const n = counts[draw.id] || 1;
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_raffle_buy_tickets", {
      p_draw_id: draw.id,
      p_ticket_count: n,
      p_consent: consent,
      p_age_attested_18: ageOk,
      p_idempotency_key: `raffle:${draw.id}:${currentUser.id}:${n}:${Date.now()}`,
    });
    setMsg(error ? error.message : `Purchased ${n} ticket(s) for ${WEEKDAYS[draw.weekday]}.`);
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-3xl px-4 py-10" role="alert">
        <h1 className="font-serif text-3xl text-zinc-50">Weekly raffle</h1>
        <p className="mt-4 text-rose-300">Raffle unavailable: {loadError}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <h1 className="font-serif text-3xl text-zinc-50">Weekly TRC Coin raffle</h1>
      <p className="mt-2 text-sm text-zinc-400">
        Entries debit your TRC Coin wallet. 10% platform fee · 90% prize pool. Africa/Lagos
        schedule. Max 10 tickets per draw.
      </p>

      <div className="mt-6 space-y-3 text-sm text-zinc-300">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} />
          I accept the raffle terms and consent to enter.
        </label>
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={ageOk} onChange={(e) => setAgeOk(e.target.checked)} />
          I am 18 years of age or older.
        </label>
      </div>

      {msg && <p className="mt-4 text-sm text-amber-200">{msg}</p>}

      <ul className="mt-8 divide-y divide-zinc-800 border-t border-zinc-800">
        {draws.map((draw) => {
          const owned = myTickets.find((t) => t.draw_id === draw.id)?.count || 0;
          return (
            <li key={draw.id} className="flex flex-wrap items-center justify-between gap-3 py-5">
              <div>
                <p className="text-zinc-100">{WEEKDAYS[draw.weekday]}</p>
                <p className="text-sm text-zinc-500">
                  {formatTrcCoin(draw.ticket_price)} TRC / ticket · {draw.winner_count} winner(s) ·{" "}
                  {draw.draw_time_local} LAGOS · {draw.status}
                </p>
                <p className="text-xs text-zinc-500">
                  Pool {formatTrcCoin(draw.gross_pool)} · Prize {formatTrcCoin(draw.prize_pool)} · You
                  hold {owned}/10
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  max={10 - owned}
                  className="w-20 border border-zinc-700 bg-zinc-950 px-2 py-2 text-sm text-zinc-100"
                  value={counts[draw.id] || 1}
                  onChange={(e) =>
                    setCounts((prev) => ({ ...prev, [draw.id]: Number(e.target.value) }))
                  }
                />
                <button
                  type="button"
                  className="bg-amber-500/90 px-3 py-2 text-sm text-zinc-950"
                  onClick={() => void buy(draw)}
                >
                  Enter
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
