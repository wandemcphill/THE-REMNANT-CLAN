"use client";

import { useCallback, useEffect, useState } from "react";

interface ChaseConfigRow {
  id: string;
  normal_correct_points: number;
  chase_match_multiplier: number;
  hot_seat_capture_penalty: number;
  hot_seat_misdirection_bonus: number;
  questions_per_player_per_stage: number;
  hot_seat_timer_ms: number;
  chaser_timer_ms: number;
  stage_scoring_policy: "reset_per_stage" | "cumulative";
  sudden_death_enabled: boolean;
  is_game_enabled: boolean;
}

export function AdminChaseDeskClient() {
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<ChaseConfigRow | null>(null);
  const [questions, setQuestions] = useState<Array<Record<string, unknown>>>([]);
  const [matches, setMatches] = useState<Array<Record<string, unknown>>>([]);
  const [reports, setReports] = useState<Array<Record<string, unknown>>>([]);
  const [disputeMatchId, setDisputeMatchId] = useState("");
  const [disputeNote, setDisputeNote] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/admin/chase", { cache: "no-store" });
    const json = await res.json();
    if (res.ok) {
      setConfig(json.config ?? null);
      setQuestions(json.questions ?? []);
      setMatches(json.matches ?? []);
      setReports(json.challengeReports ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function postAction(payload: Record<string, unknown>, message: string) {
    setFeedback(null);
    const res = await fetch("/api/admin/chase", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    setFeedback(res.ok ? message : json?.error ?? "Action failed");
    if (res.ok) await load();
  }

  if (loading) {
    return <p className="text-sm text-zinc-400">Loading CHASE controls...</p>;
  }

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-200">
          {feedback}
        </div>
      )}

      {config && (
        <section className="trc-card space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-amber-100">
              Live Rules &amp; Scoring Defaults (Future Matches)
            </h2>
            <label className="flex items-center gap-2 text-xs text-zinc-200">
              <input
                type="checkbox"
                checked={config.is_game_enabled}
                onChange={(e) => setConfig({ ...config, is_game_enabled: e.target.checked })}
              />
              CHASE Publicly Enabled
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs text-zinc-400">
              Normal Correct Points
              <input
                type="number"
                value={config.normal_correct_points}
                onChange={(e) =>
                  setConfig({ ...config, normal_correct_points: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-sm text-zinc-100"
              />
            </label>
            <label className="text-xs text-zinc-400">
              Chase Multiplier
              <input
                type="number"
                value={config.chase_match_multiplier}
                onChange={(e) =>
                  setConfig({ ...config, chase_match_multiplier: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-sm text-zinc-100"
              />
            </label>
            <label className="text-xs text-zinc-400">
              Hot-Seat Timer (ms)
              <input
                type="number"
                value={config.hot_seat_timer_ms}
                onChange={(e) =>
                  setConfig({ ...config, hot_seat_timer_ms: Number(e.target.value) })
                }
                className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-sm text-zinc-100"
              />
            </label>
            <label className="text-xs text-zinc-400">
              Stage Scoring Policy
              <select
                value={config.stage_scoring_policy}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    stage_scoring_policy: e.target.value as ChaseConfigRow["stage_scoring_policy"],
                  })
                }
                className="mt-1 w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-sm text-zinc-100"
              >
                <option value="reset_per_stage">Reset Per Stage (Preserves Match Total)</option>
                <option value="cumulative">Cumulative Across Stages</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-zinc-300">
              <input
                type="checkbox"
                checked={config.sudden_death_enabled}
                onChange={(e) =>
                  setConfig({ ...config, sudden_death_enabled: e.target.checked })
                }
              />
              Sudden-Death Tie-Breakers Active
            </label>
            <button
              type="button"
              onClick={() => postAction({ action: "update_config", ...config }, "Saved CHASE defaults.")}
              className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-400"
            >
              Save Future Config
            </button>
          </div>
        </section>
      )}

      <section className="trc-card space-y-3 rounded-2xl p-5">
        <h2 className="text-base font-bold text-amber-100">
          Question Bank Approval ({questions.length} loaded)
        </h2>
        <div className="max-h-72 space-y-2 overflow-y-auto">
          {questions.map((q) => (
            <div
              key={String(q.id)}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-zinc-100">{String(q.prompt)}</p>
                <p className="text-[11px] text-zinc-400">
                  {String(q.category)} · {String(q.difficulty)} · {String(q.review_status)}
                </p>
              </div>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() =>
                    postAction(
                      { action: "moderate_question", questionId: q.id, reviewStatus: "approved" },
                      "Question approved.",
                    )
                  }
                  className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-emerald-300 hover:bg-emerald-500/25"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={() =>
                    postAction(
                      { action: "moderate_question", questionId: q.id, reviewStatus: "rejected" },
                      "Question rejected.",
                    )
                  }
                  className="rounded-lg bg-red-500/15 px-2.5 py-1 text-red-300 hover:bg-red-500/25"
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="trc-card space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-amber-100">
            Challenge Reports ({reports.length})
          </h2>
          {reports.length === 0 ? (
            <p className="text-xs text-zinc-400">No challenge reports submitted.</p>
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
                            { action: "review_challenge_report", reportId: r.id, status: "actioned" },
                            "Challenge cancelled & report actioned.",
                          )
                        }
                        className="rounded-lg bg-red-500/20 px-2.5 py-1 text-red-200"
                      >
                        Action &amp; Cancel
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          postAction(
                            { action: "review_challenge_report", reportId: r.id, status: "dismissed" },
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

        <section className="trc-card space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-amber-100">
            Audited Match Dispute Log ({matches.length} recent)
          </h2>
          <p className="text-xs text-zinc-400">
            Completed match results and ledger postings are immutable; log audited dispute findings below.
          </p>
          <input
            type="text"
            value={disputeMatchId}
            onChange={(e) => setDisputeMatchId(e.target.value)}
            placeholder="Match UUID"
            className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
          />
          <textarea
            rows={2}
            value={disputeNote}
            onChange={(e) => setDisputeNote(e.target.value)}
            placeholder="Audited dispute investigation summary..."
            className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs text-zinc-100"
          />
          <button
            type="button"
            onClick={() =>
              postAction(
                { action: "log_dispute_review", matchId: disputeMatchId, note: disputeNote },
                "Recorded audited dispute entry.",
              )
            }
            className="rounded-xl border border-amber-500/40 bg-amber-500/15 px-4 py-2 text-xs font-bold text-amber-200"
          >
            Write Audit Entry
          </button>
        </section>
      </div>
    </div>
  );
}
