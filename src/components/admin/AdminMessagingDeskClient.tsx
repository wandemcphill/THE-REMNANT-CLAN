"use client";

import { useCallback, useEffect, useState } from "react";

export function AdminMessagingDeskClient() {
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  const [products, setProducts] = useState<Array<Record<string, unknown>>>([]);
  const [unlocks, setUnlocks] = useState<Array<Record<string, unknown>>>([]);
  const [reports, setReports] = useState<Array<Record<string, unknown>>>([]);
  const [reconciliation, setReconciliation] = useState<Record<string, unknown> | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/admin/messaging", { cache: "no-store" });
    const json = await res.json();
    if (res.ok) {
      setConfig(json.config ?? null);
      setProducts(json.products ?? []);
      setUnlocks(json.unlocks ?? []);
      setReports(json.reports ?? []);
      setReconciliation(json.reconciliation ?? null);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function postAction(payload: Record<string, unknown>, message: string) {
    const res = await fetch("/api/admin/messaging", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    setFeedback(res.ok ? message : json?.error ?? "Update failed");
    if (res.ok) await load();
  }

  if (loading) return <p className="text-sm text-zinc-400">Loading Messaging &amp; Burn telemetry...</p>;

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="rounded-xl border border-[var(--trc-mint)]/35 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-[var(--trc-mint)]">
          {feedback}
        </div>
      )}

      {reconciliation && (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <div className="trc-sheet rounded-2xl p-4">
            <p className="text-[11px] uppercase text-[var(--trc-ink-muted)]">Ledger Balanced</p>
            <p className="mt-1 text-xl font-extrabold text-[var(--trc-mint)]">
              {reconciliation.balanced ? "VERIFIED TRUE" : "CHECK AUDIT"}
            </p>
          </div>
          <div className="trc-sheet rounded-2xl p-4">
            <p className="text-[11px] uppercase text-[var(--trc-ink-muted)]">DM Escrow Held</p>
            <p className="mt-1 text-xl font-extrabold text-[var(--trc-blue)] tabular-nums">
              {Number(reconciliation.dm_escrow ?? 0).toLocaleString()} TRC
            </p>
          </div>
          <div className="trc-sheet rounded-2xl p-4">
            <p className="text-[11px] uppercase text-[var(--trc-ink-muted)]">Real Supply Burned</p>
            <p className="mt-1 text-xl font-extrabold text-rose-400 tabular-nums">
              {Number(reconciliation.burned_supply ?? 0).toLocaleString()} TRC
            </p>
          </div>
          <div className="trc-sheet rounded-2xl p-4">
            <p className="text-[11px] uppercase text-[var(--trc-ink-muted)]">Unclassified Balance</p>
            <p className="mt-1 text-xl font-extrabold text-[var(--trc-ink)] tabular-nums">
              {Number(reconciliation.other_non_contra ?? 0)}
            </p>
          </div>
        </section>
      )}

      {config && (
        <section className="trc-sheet trc-texture-vault space-y-4 rounded-2xl p-5">
          <h2 className="text-base font-bold text-[var(--trc-ink)]">
            Progressive DM Access Formula &amp; Stage Thresholds
          </h2>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {[
              ["gifter_tier_weight", "Gifter Weight"],
              ["stage1_min_score", "Stage 1 Score"],
              ["stage1_quota", "Stage 1 Quota"],
              ["stage2_min_score", "Stage 2 Score"],
              ["stage2_quota", "Stage 2 Quota"],
              ["stage3_min_score", "Stage 3 Score"],
              ["stage3_quota", "Stage 3 Quota"],
              ["stage4_min_score", "Stage 4 Score"],
              ["stage4_min_player_level", "Stage 4 Min Lv"],
              ["stage4_min_gifter_tier", "Stage 4 Min Tier"],
              ["decline_cooldown_hours", "Decline Cooldown (h)"],
              ["request_expiry_hours", "Req Expiry Hrs"],
            ].map(([key, label]) => (
              <label key={key} className="text-xs text-[var(--trc-ink-muted)]">
                {label}
                <input
                  type="number"
                  value={Number(config[key] ?? 0)}
                  onChange={(e) => setConfig({ ...config, [key]: Number(e.target.value) })}
                  className="trc-field mt-1"
                />
              </label>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => postAction({ action: "update_config", ...config }, "Saved DM access config.")}
              className="trc-btn-primary rounded-xl px-4 py-2 text-xs font-bold"
            >
              Save Thresholds
            </button>
            <button
              type="button"
              onClick={() =>
                postAction(
                  { action: "expire_stale_requests" },
                  "Swept stale unaccepted requests & restored expired escrow/slots.",
                )
              }
              className="trc-btn-quiet rounded-xl px-4 py-2 text-xs font-bold cursor-pointer"
            >
              Expire Stale Requests Now
            </button>
          </div>
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="trc-sheet space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-[var(--trc-ink)]">Paid DM Unlock Products</h2>
          <div className="trc-hairline-list space-y-2">
            {products.map((p, idx) => (
              <div
                key={String(p.code)}
                className="trc-hairline-item flex flex-wrap items-center justify-between gap-2 px-1 py-2.5 text-xs"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-[var(--trc-ink)]">{String(p.title)}</p>
                  <p className="text-[11px] text-[var(--trc-ink-muted)]">
                    {String(p.recipient_slots)} slot(s) · {String(p.duration_type)}
                    {p.duration_days ? ` (${String(p.duration_days)}d)` : ""}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    aria-label={`${String(p.title)} price TRC`}
                    value={Number(p.price_trc ?? 0)}
                    onChange={(e) => {
                      const next = [...products];
                      next[idx] = { ...p, price_trc: Number(e.target.value) };
                      setProducts(next);
                    }}
                    className="trc-field !w-20 !min-h-0 px-2 py-1 text-right text-xs"
                  />
                  <input
                    type="number"
                    min={1}
                    placeholder="Promo"
                    aria-label={`${String(p.title)} promo TRC`}
                    value={p.promo_price_trc != null ? String(p.promo_price_trc) : ""}
                    onChange={(e) => {
                      const next = [...products];
                      next[idx] = {
                        ...p,
                        promo_price_trc: e.target.value === "" ? null : Number(e.target.value),
                      };
                      setProducts(next);
                    }}
                    className="trc-field !w-20 !min-h-0 px-2 py-1 text-right text-xs"
                  />
                  {p.duration_type === "timed" && (
                    <input
                      type="number"
                      min={1}
                      max={365}
                      aria-label={`${String(p.title)} days`}
                      value={Number(p.duration_days ?? 7)}
                      onChange={(e) => {
                        const next = [...products];
                        next[idx] = { ...p, duration_days: Number(e.target.value) };
                        setProducts(next);
                      }}
                      className="trc-field !w-14 !min-h-0 px-2 py-1 text-right text-xs"
                    />
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      postAction(
                        {
                          action: "update_product",
                          code: p.code,
                          price_trc: p.price_trc,
                          promo_price_trc: p.promo_price_trc,
                          duration_days: p.duration_type === "timed" ? p.duration_days : null,
                        },
                        `Saved pricing for ${String(p.title)}.`,
                      )
                    }
                    className="rounded-lg bg-[var(--trc-blue)]/15 border border-[var(--trc-blue)]/30 px-2.5 py-1 font-semibold text-[var(--trc-blue)] cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      postAction(
                        { action: "update_product", code: p.code, is_active: !p.is_active },
                        "Updated DM pass availability.",
                      )
                    }
                    className={`rounded-lg px-2.5 py-1 font-semibold cursor-pointer ${
                      p.is_active ? "bg-emerald-500/15 text-[var(--trc-mint)]" : "bg-[var(--trc-surface-elevated)] text-[var(--trc-ink-muted)]"
                    }`}
                  >
                    {p.is_active ? "Active" : "Disabled"}
                  </button>
                </div>
              </div>
            ))}
          </div>
          {unlocks.length > 0 && (
            <div className="pt-3 border-t border-white/10 space-y-1.5">
              <p className="text-[11px] font-bold uppercase text-[var(--trc-ink-muted)]">
                Recent Paid Unlocks ({unlocks.length})
              </p>
              <div className="max-h-36 space-y-1 overflow-y-auto text-[11px]">
                {unlocks.slice(0, 12).map((u) => (
                  <div
                    key={String(u.id)}
                    className="flex items-center justify-between rounded-lg border border-white/10 bg-black/25 px-2.5 py-1"
                  >
                    <span className="text-zinc-200">
                      {String(u.duration_type)} · {Number(u.price_trc ?? 0)} TRC
                    </span>
                    <span className="text-zinc-400">{String(u.status)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="trc-sheet space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-[var(--trc-ink)]">DM Abuse Reports ({reports.length})</h2>
          {reports.length === 0 ? (
            <p className="text-xs text-[var(--trc-ink-muted)]">No abuse reports submitted.</p>
          ) : (
            <div className="space-y-2">
              {reports.map((r) => (
                <div
                  key={String(r.id)}
                  className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-zinc-200">{String(r.reason)}</p>
                    <p className="text-[11px] text-zinc-400">Status: {String(r.status)}</p>
                  </div>
                  {r.status === "open" && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          postAction(
                            { action: "review_report", reportId: r.id, status: "actioned" },
                            "Marked report actioned.",
                          )
                        }
                        className="rounded-lg bg-red-500/20 px-2.5 py-1 text-red-200"
                      >
                        Action
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          postAction(
                            { action: "review_report", reportId: r.id, status: "dismissed" },
                            "Report dismissed.",
                          )
                        }
                        className="rounded-lg bg-zinc-800 px-2.5 py-1 text-zinc-300"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
