"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { EmptyState, LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";
import { feedbackTone } from "@/lib/ui/feedback-tone";
import { QUIZ_PACK_CATALOG, TOTAL_QUIZ_PACK_QUESTIONS } from "@/lib/quiz-packs/catalog";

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
  const [busy, setBusy] = useState(false);
  const [config, setConfig] = useState<ChaseConfigRow | null>(null);
  const [questions, setQuestions] = useState<Array<Record<string, unknown>>>([]);
  const [matches, setMatches] = useState<Array<Record<string, unknown>>>([]);
  const [auditLogs, setAuditLogs] = useState<Array<Record<string, unknown>>>([]);
  const [reports, setReports] = useState<Array<Record<string, unknown>>>([]);
  const [disputeMatchId, setDisputeMatchId] = useState("");
  const [disputeNote, setDisputeNote] = useState("");
  const [feedback, setFeedback] = useState<string | null>(null);

  // Question filter & creation form
  const [qSearch, setQSearch] = useState("");
  const [qCategoryFilter, setQCategoryFilter] = useState("all");
  const [qStatusFilter, setQStatusFilter] = useState("all");
  const [newPrompt, setNewPrompt] = useState("");
  const [newCategory, setNewCategory] = useState<string>(QUIZ_PACK_CATALOG[0]?.id ?? "general_knowledge");
  const [newDifficulty, setNewDifficulty] = useState<"easy" | "medium" | "hard">("medium");
  const [newOptions, setNewOptions] = useState<[string, string, string, string]>(["", "", "", ""]);
  const [newCorrectIndex, setNewCorrectIndex] = useState(0);
  const [newExplanation, setNewExplanation] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/chase", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setConfig(json.config ?? null);
        setQuestions(json.questions ?? []);
        setMatches(json.matches ?? []);
        setAuditLogs(json.auditLogs ?? []);
        setReports(json.challengeReports ?? []);
      } else {
        setFeedback(json?.error ?? "Could not load CHASE controls.");
      }
    } catch {
      setFeedback("Network error while loading CHASE controls.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function postAction(payload: Record<string, unknown>, message: string): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/chase", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      setFeedback(res.ok ? message : json?.error ?? "Action failed");
      if (res.ok) {
        await load();
        return true;
      }
      return false;
    } catch {
      setFeedback("Network error performing CHASE desk action.");
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function handleCreateQuestion(e: React.FormEvent) {
    e.preventDefault();
    const ok = await postAction(
      {
        action: "create_question",
        prompt: newPrompt,
        category: newCategory,
        difficulty: newDifficulty,
        options: newOptions,
        correctIndex: newCorrectIndex,
        explanation: newExplanation,
        reviewStatus: "approved",
      },
      "Added curated question to live CHASE bank.",
    );
    if (ok) {
      setNewPrompt("");
      setNewOptions(["", "", "", ""]);
      setNewCorrectIndex(0);
      setNewExplanation("");
    }
  }

  async function handleLogDispute() {
    const ok = await postAction(
      { action: "log_dispute_review", matchId: disputeMatchId, note: disputeNote },
      "Recorded audited dispute entry.",
    );
    if (ok) {
      setDisputeMatchId("");
      setDisputeNote("");
    }
  }

  const questionCategories = useMemo(() => {
    const set = new Set<string>();
    for (const q of questions) {
      if (typeof q.category === "string" && q.category) set.add(q.category);
    }
    return Array.from(set).sort();
  }, [questions]);

  const filteredQuestions = useMemo(() => {
    const term = qSearch.trim().toLowerCase();
    return questions.filter((q) => {
      if (qCategoryFilter !== "all" && String(q.category) !== qCategoryFilter) return false;
      if (qStatusFilter !== "all" && String(q.review_status) !== qStatusFilter) return false;
      if (!term) return true;
      return (
        String(q.prompt ?? "").toLowerCase().includes(term) ||
        String(q.category ?? "").toLowerCase().includes(term)
      );
    });
  }, [questions, qSearch, qCategoryFilter, qStatusFilter]);

  if (loading) {
    return (
      <div className="space-y-4">
        <LoadingSkeleton rows={4} />
        <LoadingSkeleton rows={5} />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {feedback ? <StatusBanner tone={feedbackTone(feedback)} message={feedback} /> : null}

      <section className="trc-sheet rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="trc-eyebrow">Multi-Field Question Library</p>
            <h2 className="mt-1 text-base font-bold text-[var(--trc-ink)]">
              {TOTAL_QUIZ_PACK_QUESTIONS.toLocaleString()}+ Verified Questions Across {QUIZ_PACK_CATALOG.length} Fields
            </h2>
          </div>
          <span className="rounded-full border border-[var(--trc-mint)]/35 bg-emerald-500/10 px-3 py-1 text-xs font-bold text-[var(--trc-mint)]">
            Active in CHASE &amp; Quiz Practice
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {QUIZ_PACK_CATALOG.map((pack) => (
            <span
              key={pack.id}
              className="rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-2.5 py-1 text-[11px] text-[var(--trc-ink-soft)]"
            >
              <strong className="text-[var(--trc-ink)]">{pack.title}</strong> ·{" "}
              {pack.questionCount.toLocaleString()}
            </span>
          ))}
        </div>
      </section>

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
              disabled={busy}
              onClick={() => void postAction({ action: "update_config", ...config }, "Saved CHASE defaults.")}
              className="trc-btn-primary rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
            >
              {busy ? "Saving..." : "Save Future Config"}
            </button>
          </div>
        </section>
      )}

      <section className="trc-sheet space-y-4 rounded-2xl p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[var(--trc-ink)]">
            Curated DB Question Bank ({filteredQuestions.length} / {questions.length} shown)
          </h2>
        </div>

        <details className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-4">
          <summary className="cursor-pointer text-xs font-bold text-[var(--trc-blue)]">
            + Add Curated Question to Live CHASE Bank
          </summary>
          <form onSubmit={handleCreateQuestion} className="mt-3 space-y-3">
            <input
              type="text"
              required
              minLength={8}
              value={newPrompt}
              onChange={(e) => setNewPrompt(e.target.value)}
              placeholder="Question prompt *"
              className="trc-field text-xs"
            />
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <select
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value)}
                className="trc-field text-xs"
              >
                {QUIZ_PACK_CATALOG.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title}
                  </option>
                ))}
              </select>
              <select
                value={newDifficulty}
                onChange={(e) => setNewDifficulty(e.target.value as "easy" | "medium" | "hard")}
                className="trc-field text-xs"
              >
                <option value="easy">Easy</option>
                <option value="medium">Medium</option>
                <option value="hard">Hard</option>
              </select>
              <select
                value={newCorrectIndex}
                onChange={(e) => setNewCorrectIndex(Number(e.target.value))}
                className="trc-field text-xs"
              >
                <option value={0}>Correct Answer: Option A</option>
                <option value={1}>Correct Answer: Option B</option>
                <option value={2}>Correct Answer: Option C</option>
                <option value={3}>Correct Answer: Option D</option>
              </select>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(["A", "B", "C", "D"] as const).map((label, idx) => (
                <input
                  key={label}
                  type="text"
                  required
                  value={newOptions[idx]}
                  onChange={(e) => {
                    const next: [string, string, string, string] = [...newOptions] as [string, string, string, string];
                    next[idx] = e.target.value;
                    setNewOptions(next);
                  }}
                  placeholder={`Option ${label} *`}
                  className="trc-field text-xs"
                />
              ))}
            </div>
            <input
              type="text"
              value={newExplanation}
              onChange={(e) => setNewExplanation(e.target.value)}
              placeholder="Short fact / explanation (optional)"
              className="trc-field text-xs"
            />
            <button
              type="submit"
              disabled={busy}
              className="trc-btn-primary rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
            >
              {busy ? "Adding..." : "Add & Approve Question"}
            </button>
          </form>
        </details>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <input
            type="text"
            value={qSearch}
            onChange={(e) => setQSearch(e.target.value)}
            placeholder="Search prompts or categories..."
            className="trc-field text-xs"
          />
          <select
            value={qCategoryFilter}
            onChange={(e) => setQCategoryFilter(e.target.value)}
            className="trc-field text-xs"
          >
            <option value="all">All categories</option>
            {questionCategories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            value={qStatusFilter}
            onChange={(e) => setQStatusFilter(e.target.value)}
            className="trc-field text-xs"
          >
            <option value="all">All statuses</option>
            <option value="approved">Approved</option>
            <option value="in_review">In Review</option>
            <option value="draft">Draft</option>
            <option value="rejected">Rejected</option>
          </select>
        </div>

        {filteredQuestions.length === 0 ? (
          <EmptyState
            variant="inline"
            title="No questions match this filter"
            description="Clear search or change category/status filters."
          />
        ) : (
          <div className="trc-hairline-list max-h-72 overflow-y-auto">
            {filteredQuestions.map((q) => (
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
                    disabled={busy}
                    onClick={() =>
                      void postAction(
                        { action: "moderate_question", questionId: q.id, reviewStatus: "approved" },
                        "Question approved.",
                      )
                    }
                    className="rounded-lg bg-emerald-500/15 px-2.5 py-1 text-[var(--trc-mint)] hover:bg-emerald-500/25 cursor-pointer disabled:opacity-50"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void postAction(
                        { action: "moderate_question", questionId: q.id, reviewStatus: "rejected" },
                        "Question rejected.",
                      )
                    }
                    className="rounded-lg bg-rose-500/15 px-2.5 py-1 text-rose-400 hover:bg-rose-500/25 cursor-pointer disabled:opacity-50"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="trc-sheet space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-[var(--trc-ink)]">
            Challenge Reports ({reports.length})
          </h2>
          {reports.length === 0 ? (
            <EmptyState
              variant="inline"
              title="No challenge reports submitted"
              description="Reported 1v1 or group challenges appear here for staff action."
            />
          ) : (
            <div className="trc-hairline-list">
              {reports.map((r) => (
                <div
                  key={String(r.id)}
                  className="trc-hairline-item flex flex-wrap items-center justify-between gap-2 px-1 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[var(--trc-ink)]">{String(r.reason)}</p>
                    <p className="text-[11px] text-[var(--trc-ink-muted)]">
                      {r.reporter_username ? `@${String(r.reporter_username)} · ` : ""}
                      Status: {String(r.status)}
                    </p>
                  </div>
                  {r.status === "open" && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void postAction(
                            { action: "review_challenge_report", reportId: r.id, status: "actioned" },
                            "Challenge cancelled & report actioned.",
                          )
                        }
                        className="rounded-lg border border-rose-500/35 bg-rose-500/15 px-2.5 py-1 font-semibold text-rose-300 cursor-pointer disabled:opacity-50"
                      >
                        Action &amp; Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void postAction(
                            { action: "review_challenge_report", reportId: r.id, status: "dismissed" },
                            "Report dismissed.",
                          )
                        }
                        className="trc-btn-quiet !min-h-0 !px-2.5 !py-1 text-xs disabled:opacity-50"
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
            disabled={busy || !disputeMatchId.trim() || disputeNote.trim().length < 5}
            onClick={() => void handleLogDispute()}
            className="trc-btn-primary rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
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
                    className="flex items-center justify-between rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-2.5 py-1.5"
                  >
                    <button
                      type="button"
                      onClick={() => setDisputeMatchId(String(m.id))}
                      className="font-mono font-semibold text-[var(--trc-blue)] hover:underline cursor-pointer"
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
                    className="rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-2.5 py-1.5 text-[var(--trc-ink-soft)]"
                  >
                    <span className="font-semibold text-[var(--trc-ink)]">{String(a.event_type)}</span> ·{" "}
                    <span className="font-mono text-[var(--trc-ink-muted)]">{String(a.entity_id ?? "")}</span>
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
