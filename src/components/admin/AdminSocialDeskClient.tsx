"use client";

import { useCallback, useEffect, useState } from "react";
import { EmptyState, LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";
import { feedbackTone } from "@/lib/ui/feedback-tone";

export function AdminSocialDeskClient() {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reports, setReports] = useState<Array<Record<string, unknown>>>([]);
  const [milestones, setMilestones] = useState<Array<Record<string, unknown>>>([]);
  const [topAccounts, setTopAccounts] = useState<Array<Record<string, unknown>>>([]);
  const [recentActivity, setRecentActivity] = useState<Array<Record<string, unknown>>>([]);
  const [followAbuseFlags, setFollowAbuseFlags] = useState<Array<Record<string, unknown>>>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/social", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setReports(json.photoReports ?? []);
        setMilestones(json.milestones ?? []);
        setTopAccounts(json.topFollowerAccounts ?? []);
        setRecentActivity(json.recentActivity ?? []);
        setFollowAbuseFlags(json.followAbuseFlags ?? []);
      } else {
        setFeedback(json?.error ?? "Could not load social safety telemetry.");
      }
    } catch {
      setFeedback("Network error loading social safety telemetry.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function postAction(payload: Record<string, unknown>, message: string) {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch("/api/admin/social", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      setFeedback(res.ok ? message : json?.error ?? "Action failed");
      if (res.ok) await load();
    } catch {
      setFeedback("Network error updating social safety record.");
    } finally {
      setBusy(false);
    }
  }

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

      <section className="trc-sheet space-y-3 rounded-2xl p-5">
        <h2 className="text-base font-bold text-[var(--trc-ink)]">
          Uploaded Profile Photo Reports ({reports.length})
        </h2>
        {reports.length === 0 ? (
          <EmptyState
            variant="inline"
            title="No open photo reports"
            description="Reported profile avatars appear here with preview thumbnails for moderation."
          />
        ) : (
          <div className="space-y-2">
            {reports.map((r) => {
              const avatarSrc =
                typeof r.current_avatar_url === "string" && r.current_avatar_url
                  ? r.current_avatar_url
                  : typeof r.avatar_url === "string" && r.avatar_url
                    ? r.avatar_url
                    : null;
              return (
                <div
                  key={String(r.id)}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-3 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {avatarSrc ? (
                      <img
                        src={avatarSrc}
                        alt="Reported profile avatar"
                        loading="lazy"
                        className="h-11 w-11 shrink-0 rounded-xl border border-[var(--trc-border)] object-cover"
                      />
                    ) : null}
                    <div className="min-w-0">
                      <p className="font-semibold text-[var(--trc-ink)]">{String(r.reason)}</p>
                      <p className="text-[11px] text-[var(--trc-ink-muted)]">
                        Member:{" "}
                        {r.reported_username
                          ? `@${String(r.reported_username)}`
                          : String(r.reported_user_id)}
                        {r.reporter_username ? ` · Reported by @${String(r.reporter_username)}` : ""}
                        {" · "}Status: {String(r.status)}
                      </p>
                    </div>
                  </div>
                  {r.status === "open" && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void postAction(
                            { action: "review_photo_report", reportId: r.id, status: "removed" },
                            "Profile photo flagged and cleared.",
                          )
                        }
                        className="rounded-lg border border-rose-500/35 bg-rose-500/15 px-3 py-1 font-semibold text-rose-300 cursor-pointer disabled:opacity-50"
                      >
                        Remove Photo
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void postAction(
                            { action: "review_photo_report", reportId: r.id, status: "dismissed" },
                            "Report dismissed.",
                          )
                        }
                        className="trc-btn-quiet !min-h-0 !px-3 !py-1 text-xs disabled:opacity-50"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="trc-sheet space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-[var(--trc-ink)]">Follower Milestones</h2>
          <div className="space-y-2">
            {milestones.map((m, idx) => (
              <div
                key={String(m.code)}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--trc-ink)]">{String(m.title)}</p>
                  <p className="text-[11px] text-[var(--trc-ink-muted)]">Code: {String(m.code)}</p>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    aria-label={`${String(m.title)} minimum followers`}
                    value={Number(m.min_followers ?? 1)}
                    onChange={(e) => {
                      const next = [...milestones];
                      next[idx] = { ...m, min_followers: Number(e.target.value) };
                      setMilestones(next);
                    }}
                    className="trc-field !w-20 !min-h-0 px-2 py-1 text-right text-xs"
                  />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void postAction(
                        {
                          action: "update_milestone",
                          code: m.code,
                          min_followers: m.min_followers,
                          is_active: m.is_active,
                        },
                        `Saved ${String(m.title)} threshold.`,
                      )
                    }
                    className="rounded-lg border border-[var(--trc-blue)]/30 bg-[var(--trc-blue)]/15 px-2.5 py-1 font-semibold text-[var(--trc-blue)] cursor-pointer disabled:opacity-50"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void postAction(
                        {
                          action: "update_milestone",
                          code: m.code,
                          min_followers: m.min_followers,
                          is_active: !m.is_active,
                        },
                        `Milestone ${m.code} updated.`,
                      )
                    }
                    className={`rounded-lg px-2.5 py-1 font-semibold cursor-pointer disabled:opacity-50 ${
                      m.is_active
                        ? "bg-emerald-500/15 text-[var(--trc-mint)]"
                        : "bg-[var(--trc-surface)] text-[var(--trc-ink-muted)]"
                    }`}
                  >
                    {m.is_active ? "Active" : "Paused"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="trc-sheet space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-[var(--trc-ink)]">
            High-Follower Audit Watchlist
          </h2>
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {topAccounts.map((acc) => (
              <div
                key={String(acc.id)}
                className="flex items-center justify-between rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-3 py-2 text-xs"
              >
                <span className="font-semibold text-[var(--trc-ink)]">
                  @{String(acc.username)} (Lv.{String(acc.player_level ?? 0)})
                </span>
                <span className="font-semibold text-[var(--trc-blue)]">
                  {String(acc.follower_count ?? 0)} followers · {String(acc.following_count ?? 0)} following
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="trc-sheet space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-[var(--trc-ink)]">
            Follow Abuse Flags ({followAbuseFlags.length})
          </h2>
          {followAbuseFlags.length === 0 ? (
            <EmptyState
              variant="inline"
              title="No follow-churn flags raised"
              description="Automated follow-abuse alerts will appear here when triggered."
            />
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {followAbuseFlags.map((flag) => (
                <div
                  key={String(flag.id)}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-[var(--trc-ink)]">
                      {String(flag.flag_reason)} ({String(flag.event_count ?? 1)} events)
                    </p>
                    <p className="text-[11px] text-[var(--trc-ink-muted)]">
                      Member:{" "}
                      {flag.username ? `@${String(flag.username)}` : String(flag.user_id)} ·{" "}
                      {String(flag.status)}
                    </p>
                  </div>
                  {flag.status === "open" && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void postAction(
                            { action: "review_follow_abuse", flagId: flag.id, status: "reviewed" },
                            "Flag marked reviewed.",
                          )
                        }
                        className="rounded-lg border border-[var(--trc-blue)]/35 bg-[var(--trc-blue)]/15 px-2.5 py-1 font-semibold text-[var(--trc-blue)] cursor-pointer disabled:opacity-50"
                      >
                        Review
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void postAction(
                            { action: "review_follow_abuse", flagId: flag.id, status: "dismissed" },
                            "Flag dismissed.",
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
            Recent Public Activity Events ({recentActivity.length})
          </h2>
          {recentActivity.length === 0 ? (
            <EmptyState
              variant="inline"
              title="No recent public activity events"
              description="Member milestones and live arena achievements appear here."
            />
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {recentActivity.map((ev) => (
                <div
                  key={String(ev.id)}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-3 py-2 text-xs"
                >
                  <span className="truncate font-semibold text-[var(--trc-ink)]">{String(ev.title)}</span>
                  <span className="shrink-0 text-[11px] text-[var(--trc-ink-muted)]">
                    {String(ev.activity_type)} · {String(ev.visibility)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
