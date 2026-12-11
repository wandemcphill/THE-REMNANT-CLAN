"use client";

import { useCallback, useEffect, useState } from "react";

export function AdminProgressionDeskClient() {
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  const [tiers, setTiers] = useState<Array<Record<string, unknown>>>([]);
  const [seasons, setSeasons] = useState<Array<Record<string, unknown>>>([]);
  const [anomalies, setAnomalies] = useState<Array<Record<string, unknown>>>([]);
  const [failedGifts, setFailedGifts] = useState<Array<Record<string, unknown>>>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/admin/progression", { cache: "no-store" });
    const json = await res.json();
    if (res.ok) {
      setConfig(json.progressionConfig ?? null);
      setTiers(json.gifterTiers ?? []);
      setSeasons(json.seasons ?? []);
      setAnomalies(json.anomalies ?? []);
      setFailedGifts(json.failedGifts ?? []);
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
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-200">
          {feedback}
        </div>
      )}

      {config && (
        <section className="trc-card space-y-4 rounded-2xl p-5">
          <h2 className="text-base font-bold text-amber-100">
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
              <label key={key} className="text-xs text-zinc-400">
                {label}
                <input
                  type="number"
                  value={Number(config[key] ?? 0)}
                  onChange={(e) => setConfig({ ...config, [key]: Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-sm text-zinc-100"
                />
              </label>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              postAction({ action: "update_progression_config", ...config }, "Saved progression rules.")
            }
            className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-400"
          >
            Save Progression Rules
          </button>
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="trc-card space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-amber-100">Gifter Tier Thresholds (0-6)</h2>
          <div className="space-y-2">
            {tiers.map((t, idx) => (
              <div
                key={String(t.tier)}
                className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs"
              >
                <span className="font-semibold text-amber-200">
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
                    className="w-28 rounded border border-zinc-700 bg-zinc-950 px-2 py-1 text-right text-xs text-zinc-100"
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
                    className="rounded-lg bg-amber-500/15 px-2.5 py-1 text-amber-200"
                  >
                    Save
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="trc-card space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-amber-100">
            Rating Anomalies &amp; Reversed Gifts
          </h2>
          <p className="text-xs text-zinc-400">
            Active Seasons: {seasons.filter((s) => s.is_active).map((s) => String(s.title)).join(", ") || "None"} · Reversed/Failed Gifts: {failedGifts.length}
          </p>
          {anomalies.length === 0 ? (
            <p className="text-xs text-zinc-400">No boosting or rating anomalies flagged.</p>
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
                    <button
                      type="button"
                      onClick={() =>
                        postAction(
                          { action: "review_anomaly", anomalyId: a.id, status: "confirmed_abuse" },
                          "Marked confirmed boosting.",
                        )
                      }
                      className="rounded-lg bg-red-500/20 px-2.5 py-1 text-red-200"
                    >
                      Confirm Abuse
                    </button>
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
