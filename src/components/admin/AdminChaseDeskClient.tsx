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
  reveal_hold_ms: number;
  stage_scoring_policy: "reset_per_stage" | "cumulative";
  sudden_death_enabled: boolean;
  is_game_enabled: boolean;
}

export function AdminChaseDeskClient() {
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<ChaseConfigRow | null>(null);
  const [questions, setQuestions] = useState<Array<Record<string, unknown>>>([]);
  const [matches, setMatches] = useState<Array<Record<string, unknown>>>([]);
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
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
      setAuditLogs(json.auditLogs ?? []);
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
        <div className="rounded-xl border border-[var(--trc-mint)]/35 bg-emerald-500/10 px-4 py-2.5 text-xs font-semibold text-[var(--trc-mint)]">
          {feedback}
        </div>
      )}

      {config && (
        <section className="trc-sheet trc-texture-vault space-y-4 rounded-2xl p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[var(--trc-ink)]">
              Live Rules &amp; Scoring Defaults (Future Matches)
            </h2>
            <label className="flex items-center gap-2 text-xs text-[var(--trc-ink)]">
              <input
                type="checkbox"
                checked={config.is_game_enabled}
                onChange={(e) => setConfig({ ...config, is_game_enabled: e.target.checked })}
              />
              CHASE Publicly Enabled
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs text-[var(--trc-ink-muted)]">
              Normal Correct Points
              <input
                type="number"
                value={config.normal_correct_points}
                onChange={(e) =>
                  setConfig({ ...config, normal_correct_points: Number(e.target.value) })
                }
                className="trc-field mt-1"
              />
            </label>
            <label className="text-xs text-[var(--trc-ink-muted)]">
              Chase Multiplier
              <input
                type="number"
                value={config.chase_match_multiplier}
                onChange={(e) =>
                  setConfig({ ...config, chase_match_multiplier: Number(e.target.value) })
                }
                className="trc-field mt-1"
              />
            </label>
            <label className="text-xs text-[var(--trc-ink-muted)]">
              Hot-Seat Timer (ms)
              <input
                type="number"
                value={config.hot_seat_timer_ms}
                onChange={(e) =>
                  setConfig({ ...config, hot_seat_timer_ms: Number(e.target.value) })
                }
                className="trc-field mt-1"
              />
            </label>
            <label className="text-xs text-[var(--trc-ink-muted)]">
              Capture Penalty
              <input
                type="number"
                value={config.hot_seat_capture_penalty}
                onChange={(e) =>
                  setConfig({ ...config, hot_seat_capture_penalty: Number(e.target.value) })
                }
                className="trc-field mt-1"
              />
            </label>
            <label className="text-xs text-[var(--trc-ink-muted)]">
              Misdirection Bonus
              <input
                type="number"
                value={config.hot_seat_misdirection_bonus}
                onChange={(e) =>
                  setConfig({ ...config, hot_seat_misdirection_bonus: Number(e.target.value) })
                }
                className="trc-field mt-1"
              />
            </label>
            <label className="text-xs text-[var(--trc-ink-muted)]">
              Hot-Seat Qs / Stage
              <input
                type="number"
                value={config.questions_per_player_per_stage}
                onChange={(e) =>
                  setConfig({ ...config, questions_per_player_per_stage: Number(e.target.value) })
                }
                className="trc-field mt-1"
              />
            </label>
            <label className="text-xs text-[var(--trc-ink-muted)]">
              Chaser Timer (ms)
              <input
                type="number"
                value={config.chaser_timer_ms}
                onChange={(e) =>
                  setConfig({ ...config, chaser_timer_ms: Number(e.target.value) })
                }
                className="trc-field mt-1"
              />
            </label>
            <label className="text-xs text-[var(--trc-ink-muted)]">
              Reveal Hold (ms)
              <input
                type="number"
                value={config.reveal_hold_ms ?? 5000}
                onChange={(e) =>
                  setConfig({ ...config, reveal_hold_ms: Number(e.target.value) })
                }
                className="trc-field mt-1"
              />
            </label>
            <label className="text-xs text-[var(--trc-ink-muted)]">
              Stage Scoring Policy
              <select
                value={config.stage_scoring_policy}
                onChange={(e) =>
                  setConfig({
                    ...config,
                    stage_scoring_policy: e.target.value as ChaseConfigRow["stage_scoring_policy"],
                  })
                }
                className="trc-field mt-1"
              >
                <option value="reset_per_stage">Reset Per Stage (Preserves Match Total)</option>
                <option value="cumulative">Cumulative Across Stages</option>
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-xs text-[var(--trc-ink-muted)]">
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
              className="trc-btn-primary rounded-xl px-4 py-2 text-xs font-bold"
            >
              Save Future Config
            </button>
          </div>
        </section>
      )}

      <section className="trc-sheet space-y-3 rounded-2xl p-5">
        <h2 className="text-base font-bold text-[var(--trc-ink)]">
          Question Bank Approval ({questions.length} loaded)
        </h2>
        <div className="trc-hairline-list max-h-72 overflow-y-auto">
          {questions.map((q) => (
            <div
              key={String(q.id)}
              className="trc-hairline-item flex flex-wrap items-center justify-between gap-2 px-1 py-2.5 text-xs"
            >
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold text-[var(--trc-ink)]">{String(q.prompt)}</p>
                <p className="text-[11px] text-[var(--trc-ink-muted)]">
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
                  className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[var(--trc-mint)] hover:bg-emerald-500/25 cursor-pointer"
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
                  className="rounded-lg bg-red-500/15 px-2.5 py-1 text-red-400 hover:bg-red-500/25 cursor-pointer"
                >
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="trc-sheet space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-[var(--trc-ink)]">
            Challenge Reports ({reports.length})
          </h2>
          {reports.length === 0 ? (
            <p className="text-xs text-[var(--trc-ink-muted)]">No challenge reports submitted.</p>
          ) : (
            <div className="trc-hairline-list">
              {reports.map((r) => (
                <div
                  key={String(r.id)}
                  className="trc-hairline-item flex items-center justify-between gap-2 px-1 py-2.5 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[var(--trc-ink)]">{String(r.reason)}</p>
                    <p className="text-[11px] text-[var(--trc-ink-muted)]">Status: {String(r.status)}</p>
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
                        className="rounded-lg bg-red-500/20 px-2.5 py-1 text-red-300 cursor-pointer"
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
                        className="rounded-lg bg-[var(--trc-surface-elevated)] px-2.5 py-1 text-[var(--trc-ink-muted)] cursor-pointer"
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

        <section className="trc-sheet space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-[var(--trc-ink)]">
            Audited Match Dispute Log ({matches.length} recent)
          </h2>
          <p className="text-xs text-[var(--trc-ink-muted)]">
            Completed match results and ledger postings are immutable; log audited dispute findings below.
          </p>
          <input
            type="text"
            value={disputeMatchId}
            onChange={(e) => setDisputeMatchId(e.target.value)}
            placeholder="Match UUID"
            className="trc-field text-xs"
          />
          <textarea
            rows={2}
            value={disputeNote}
            onChange={(e) => setDisputeNote(e.target.value)}
            placeholder="Audited dispute investigation summary..."
            className="trc-field text-xs"
          />
          <button
            type="button"
            onClick={() =>
              postAction(
                { action: "log_dispute_review", matchId: disputeMatchId, note: disputeNote },
                "Recorded audited dispute entry.",
              )
            }
            className="trc-btn-primary rounded-xl px-4 py-2 text-xs font-bold"
          >
            Write Audit Entry
          </button>

          {matches.length > 0 && (
            <div className="pt-2 space-y-1.5">
              <p className="text-[11px] font-bold uppercase text-[var(--trc-ink-muted)]">
                Recent CHASE Matches
              </p>
              <div className="max-h-40 space-y-1 overflow-y-auto text-[11px]">
                {matches.map((m) => (
                  <div
                    key={String(m.id)}
                    className="flex items-center justify-between rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => setDisputeMatchId(String(m.id))}
                      className="font-mono text-amber-300 hover:underline cursor-pointer"
                    >
                      {String(m.id).slice(0, 12)}…
                    </button>
                    <span className="text-[var(--trc-ink-muted)]">
                      {String(m.status)} · R{String(m.round ?? 1)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {auditLogs.length > 0 && (
            <div className="pt-2 space-y-1.5">
              <p className="text-[11px] font-bold uppercase text-[var(--trc-ink-muted)]">
                Recent Admin Audit Entries ({auditLogs.length})
              </p>
              <div className="max-h-36 space-y-1 overflow-y-auto text-[11px]">
                {auditLogs.map((a) => (
                  <div
                    key={String(a.id)}
                    className="rounded-lg border border-white/10 bg-black/30 px-2.5 py-1.5 text-zinc-300"
                  >
                    <span className="font-semibold text-amber-200">{String(a.event_type)}</span> ·{" "}
                    <span className="font-mono text-zinc-400">{String(a.entity_id ?? "")}</span>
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
