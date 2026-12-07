"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { formatTrcCoin } from "@/lib/finance/money";
import type { TrcFinanceSettings } from "@/lib/finance/types";

type Draw = {
  id: string;
  weekday: number;
  winner_count: number;
  ticket_price: number | string;
  config_frozen: boolean;
  status: string;
};

type Props = {
  reconciliation: Record<string, unknown> | null;
  settings: TrcFinanceSettings | null;
  metrics: Record<string, number>;
  draws: Draw[];
};

const WEEKDAYS = ["", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function FinanceControlTowerClient({
  reconciliation,
  settings,
  metrics,
  draws,
}: Props) {
  const [msg, setMsg] = useState<string | null>(null);
  const [winnerCounts, setWinnerCounts] = useState<Record<string, number>>(
    Object.fromEntries(draws.map((d) => [d.id, d.winner_count]))
  );
  const [paystack, setPaystack] = useState(Boolean(settings?.paystack_enabled));
  const [korapay, setKorapay] = useState(Boolean(settings?.korapay_enabled));
  const [mode, setMode] = useState(settings?.payment_mode ?? "paused");

  async function saveProviders() {
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_coin_update_finance_settings", {
      p_patch: {
        payment_mode: mode,
        paystack_enabled: paystack,
        korapay_enabled: korapay,
      },
    });
    setMsg(error ? error.message : "Provider settings saved.");
  }

  async function saveWinnerCount(drawId: string) {
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_raffle_set_winner_count", {
      p_draw_id: drawId,
      p_winner_count: winnerCounts[drawId],
    });
    setMsg(error ? error.message : "Winner count updated.");
  }

  return (
    <div className="space-y-10">
      {msg && <p className="text-sm text-amber-200">{msg}</p>}

      {!reconciliation ? (
        <p className="text-rose-300" role="alert">
          Ledger reconciliation unavailable — no figures shown.
        </p>
      ) : (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {Object.entries(reconciliation).map(([k, v]) => (
            <div key={k} className="border-b border-zinc-800 py-2">
              <p className="text-[11px] uppercase tracking-wide text-zinc-500">{k}</p>
              <p className="font-mono text-zinc-100">
                {typeof v === "boolean" ? String(v) : formatTrcCoin(String(v))}
              </p>
            </div>
          ))}
        </section>
      )}

      <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {Object.entries(metrics).map(([k, v]) => (
          <div key={k} className="border-b border-zinc-800 py-2">
            <p className="text-[11px] uppercase tracking-wide text-zinc-500">{k}</p>
            <p className="font-mono text-xl text-amber-200">{v}</p>
          </div>
        ))}
      </section>

      <section>
        <h2 className="text-lg text-zinc-100">Payment controls</h2>
        <div className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <select
            className="border border-zinc-700 bg-zinc-950 px-3 py-2"
            value={mode}
            onChange={(e) => setMode(e.target.value as typeof mode)}
          >
            <option value="paused">Paused</option>
            <option value="automatic">Automatic</option>
            <option value="manual">Manual</option>
          </select>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={paystack}
              onChange={(e) => setPaystack(e.target.checked)}
            />
            Paystack
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={korapay}
              onChange={(e) => setKorapay(e.target.checked)}
            />
            Korapay
          </label>
          <button
            type="button"
            className="trc-gold-btn rounded-xl px-4 text-sm"
            onClick={() => void saveProviders()}
          >
            Save
          </button>
        </div>
      </section>

      <section>
        <h2 className="text-lg text-zinc-100">Raffle winner counts</h2>
        <ul className="mt-3 divide-y divide-zinc-800 border-t border-zinc-800">
          {draws.map((d) => (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <p className="text-sm text-zinc-300">
                {WEEKDAYS[d.weekday]} · ticket {formatTrcCoin(d.ticket_price)} · {d.status}
                {d.config_frozen ? " · frozen" : ""}
              </p>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={1}
                  className="w-20 border border-zinc-700 bg-zinc-950 px-2 py-1"
                  value={winnerCounts[d.id]}
                  disabled={d.config_frozen}
                  onChange={(e) =>
                    setWinnerCounts((prev) => ({
                      ...prev,
                      [d.id]: Number(e.target.value),
                    }))
                  }
                />
                <button
                  type="button"
                  disabled={d.config_frozen}
                  className="border border-zinc-600 px-3 py-1 text-xs disabled:opacity-40"
                  onClick={() => void saveWinnerCount(d.id)}
                >
                  Set
                </button>
              </div>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
