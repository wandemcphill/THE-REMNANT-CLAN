"use client";

import { useCallback, useEffect, useState } from "react";

export function AdminProgressionDeskClient() {
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  const [tiers, setTiers] = useState<Array<Record<string, unknown>>>([]);
  const [seasons, setSeasons] = useState<Array<Record<string, unknown>>>([]);
  const [anomalies, setAnomalies] = useState<Array<Record<string, unknown>>>([]);
  const [failedGifts, setFailedGifts] = useState<Array<Record<string, unknown>>>([]);
  const [refundableGifts, setRefundableGifts] = useState<Array<Record<string, unknown>>>([]);
  const [isOwner, setIsOwner] = useState(false);
  const [refundReason, setRefundReason] = useState("Verified dispute / duplicate delivery reversal");
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/admin/progression", { cache: "no-store" });
    const json = await res.json();
    if (res.ok) {
      setIsOwner(Boolean(json.isOwner));
      setConfig(json.progressionConfig ?? null);
      setTiers(json.gifterTiers ?? []);
      setSeasons(json.seasons ?? []);
      setAnomalies(json.anomalies ?? []);
      setFailedGifts(json.failedGifts ?? []);
      setRefundableGifts(json.refundableGifts ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function postAction(payload: Record<string, unknown>, message: string) {
    const res = await fetch("/api/admin/progression", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    setFeedback(res.ok ? message : json?.error ?? "Update failed");
    if (res.ok) await load();
  }

  if (loading) return <p className="text-sm text-zinc-400">Loading Progression &amp; Gifter Tier controls...</p>;

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="rounded-xl border border-[var(--trc-mint)]/35 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-[var(--trc-mint)]">
          {feedback}
        </div>
      )}

      {config && (
        <section className="trc-sheet trc-texture-vault space-y-4 rounded-2xl p-5">
          <h2 className="text-base font-bold text-[var(--trc-ink)]">
            Cross-Game Level 0-70 &amp; Anti-Boosting Settings ({String(config.algorithm_version)})
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:grid-cols-5">
            {[
              ["min_ranked_matches_for_level_1", "Min Matches for Lv1"],
              ["single_game_level_cap", "Single-Game Lv Cap"],
              ["min_matches_for_leaderboard", "Leaderboard Min Matches"],
              ["repeat_opponent_window_hours", "Repeat Opp Window (h)"],
              ["repeat_opponent_full_weight_cap", "Full-Weight Pair Cap"],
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
          <button
            type="button"
            onClick={() =>
              postAction({ action: "update_progression_config", ...config }, "Saved progression rules.")
            }
            className="trc-btn-primary rounded-xl px-4 py-2 text-xs font-bold"
          >
            Save Progression Rules
          </button>
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="trc-sheet space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-[var(--trc-ink)]">Gifter Tier Thresholds (0-6)</h2>
          <div className="trc-hairline-list">
            {tiers.map((t, idx) => (
              <div
                key={String(t.tier)}
                className="trc-hairline-item flex items-center justify-between gap-2 px-1 py-2.5 text-xs"
              >
                <span className="font-semibold text-[var(--trc-blue)]">
                  T{String(t.tier)} · {String(t.badge_name)}
                </span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    value={Number(t.min_spend_trc ?? 0)}
                    onChange={(e) => {
                      const next = [...tiers];
                      next[idx] = { ...t, min_spend_trc: Number(e.target.value) };
                      setTiers(next);
                    }}
                    className="trc-field !w-28 !min-h-0 px-2 py-1 text-right text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      postAction(
                        {
                          action: "update_gifter_tier",
                          tier: t.tier,
                          badge_name: t.badge_name,
                          min_spend_trc: t.min_spend_trc,
                        },
                        `Saved Tier ${String(t.tier)} threshold.`,
                      )
                    }
                    className="rounded-lg bg-[var(--trc-blue)]/12 border border-[var(--trc-blue)]/30 px-2.5 py-1 font-semibold text-[var(--trc-blue)] hover:bg-[var(--trc-blue)]/20 cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="trc-sheet space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-[var(--trc-ink)]">
            Rating Anomalies &amp; Reversed Gifts
          </h2>
          <p className="text-xs text-[var(--trc-ink-muted)]">
            Active Seasons: {seasons.filter((s) => s.is_active).map((s) => String(s.title)).join(", ") || "None"} · Reversed/Failed Gifts: {failedGifts.length}
          </p>
          {anomalies.length === 0 ? (
            <p className="text-xs text-[var(--trc-ink-muted)]">No boosting or rating anomalies flagged.</p>
          ) : (
            <div className="space-y-2">
              {anomalies.map((a) => (
                <div
                  key={String(a.id)}
                  className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-zinc-100">
                      {String(a.anomaly_type)} ({String(a.game_type)})
                    </p>
                    <p className="text-[11px] text-zinc-400">Status: {String(a.status)}</p>
                  </div>
                  {a.status === "open" && (
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          postAction(
                            { action: "review_anomaly", anomalyId: a.id, status: "reviewed" },
                            "Marked anomaly reviewed.",
                          )
                        }
                        className="rounded-lg bg-sky-500/20 px-2.5 py-1 text-sky-200 cursor-pointer"
                      >
                        Reviewed
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          postAction(
                            { action: "review_anomaly", anomalyId: a.id, status: "dismissed" },
                            "Anomaly dismissed.",
                          )
                        }
                        className="rounded-lg bg-zinc-800 px-2.5 py-1 text-zinc-300 cursor-pointer"
                      >
                        Dismiss
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          postAction(
                            { action: "review_anomaly", anomalyId: a.id, status: "confirmed_abuse" },
                            "Marked confirmed boosting.",
                          )
                        }
                        className="rounded-lg bg-red-500/20 px-2.5 py-1 text-red-200 cursor-pointer"
                      >
                        Confirm Abuse
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {failedGifts.length > 0 && (
            <div className="pt-3 border-t border-white/10 space-y-1.5">
              <p className="text-[11px] font-bold uppercase text-[var(--trc-ink-muted)]">
                Failed / Reversed Gifts Reconciliation ({failedGifts.length})
              </p>
              <div className="max-h-40 space-y-1 overflow-y-auto text-[11px]">
                {failedGifts.map((fg) => (
                  <div
                    key={String(fg.id)}
                    className="flex items-center justify-between rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5"
                  >
                    <span className="text-zinc-200">
                      {String(fg.gift_kind)} · {Number(fg.gross_amount ?? 0)} TRC
                    </span>
                    <span className="text-rose-300">{String(fg.status)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {isOwner && refundableGifts.length > 0 && (
            <div className="pt-3 border-t border-white/10 space-y-2">
              <p className="text-[11px] font-bold uppercase text-amber-300">
                Owner Audited Gift Reversal ({refundableGifts.length} delivered)
              </p>
              <input
                type="text"
                value={refundReason}
                onChange={(e) => setRefundReason(e.target.value)}
                placeholder="Audit reason for reversal"
                className="trc-field text-xs"
              />
              <div className="max-h-48 space-y-1.5 overflow-y-auto text-[11px]">
                {refundableGifts.map((g) => (
                  <div
                    key={String(g.id)}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-white/10 bg-black/25 px-2.5 py-1.5"
                  >
                    <span className="text-zinc-200">
                      {String(g.gift_kind)} · {Number(g.gross_amount ?? 0)} TRC · {String(g.context_type ?? "direct")}
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        postAction(
                          {
                            action: "refund_gift",
                            giftId: g.id,
                            reason: refundReason,
                            idempotencyKey: `owner-refund-${String(g.id)}`,
                          },
                          `Refunded gift ${String(g.id).slice(0, 8)} and reversed Gifter Tier spend.`,
                        )
                      }
                      className="rounded-lg border border-rose-400/40 bg-rose-500/15 px-2 py-0.5 font-semibold text-rose-200 hover:bg-rose-500/25 cursor-pointer"
                    >
                      Reverse &amp; Refund
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
