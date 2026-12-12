"use client";

import { useCallback, useEffect, useState } from "react";

export function AdminSocialDeskClient() {
  const [loading, setLoading] = useState(true);
  const [reports, setReports] = useState<Array<Record<string, unknown>>>([]);
  const [milestones, setMilestones] = useState<Array<Record<string, unknown>>>([]);
  const [topAccounts, setTopAccounts] = useState<Array<Record<string, unknown>>>([]);
  const [recentActivity, setRecentActivity] = useState<Array<Record<string, unknown>>>([]);
  const [followAbuseFlags, setFollowAbuseFlags] = useState<Array<Record<string, unknown>>>([]);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const res = await fetch("/api/admin/social", { cache: "no-store" });
    const json = await res.json();
    if (res.ok) {
      setReports(json.photoReports ?? []);
      setMilestones(json.milestones ?? []);
      setTopAccounts(json.topFollowerAccounts ?? []);
      setRecentActivity(json.recentActivity ?? []);
      setFollowAbuseFlags(json.followAbuseFlags ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function postAction(payload: Record<string, unknown>, message: string) {
    const res = await fetch("/api/admin/social", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = await res.json();
    setFeedback(res.ok ? message : json?.error ?? "Action failed");
    if (res.ok) await load();
  }

  if (loading) return <p className="text-sm text-zinc-400">Loading Social &amp; Photo safety...</p>;

  return (
    <div className="space-y-6">
      {feedback && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-200">
          {feedback}
        </div>
      )}

      <section className="trc-card space-y-3 rounded-2xl p-5">
        <h2 className="text-base font-bold text-amber-100">
          Uploaded Profile Photo Reports ({reports.length})
        </h2>
        {reports.length === 0 ? (
          <p className="text-xs text-zinc-400">No open photo reports.</p>
        ) : (
          <div className="space-y-2">
            {reports.map((r) => (
              <div
                key={String(r.id)}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-zinc-100">{String(r.reason)}</p>
                  <p className="text-[11px] text-zinc-400">
                    User: {String(r.reported_user_id)} · Status: {String(r.status)}
                  </p>
                </div>
                {r.status === "open" && (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        postAction(
                          { action: "review_photo_report", reportId: r.id, status: "removed" },
                          "Profile photo flagged and cleared.",
                        )
                      }
                      className="rounded-lg bg-red-500/20 px-3 py-1 text-red-200"
                    >
                      Remove Photo
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        postAction(
                          { action: "review_photo_report", reportId: r.id, status: "dismissed" },
                          "Report dismissed.",
                        )
                      }
                      className="rounded-lg bg-zinc-800 px-3 py-1 text-zinc-300"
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="trc-card space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-amber-100">Follower Milestones</h2>
          <div className="space-y-2">
            {milestones.map((m, idx) => (
              <div
                key={String(m.code)}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-zinc-100">{String(m.title)}</p>
                  <p className="text-[11px] text-zinc-400">Code: {String(m.code)}</p>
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
                    className="w-20 rounded-lg border border-white/10 bg-black/50 px-2 py-1 text-right text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      postAction(
                        {
                          action: "update_milestone",
                          code: m.code,
                          min_followers: m.min_followers,
                          is_active: m.is_active,
                        },
                        `Saved ${String(m.title)} threshold.`,
                      )
                    }
                    className="rounded-lg bg-amber-500/15 px-2.5 py-1 font-semibold text-amber-200 cursor-pointer"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      postAction(
                        {
                          action: "update_milestone",
                          code: m.code,
                          min_followers: m.min_followers,
                          is_active: !m.is_active,
                        },
                        `Milestone ${m.code} updated.`,
                      )
                    }
                    className={`rounded-lg px-2.5 py-1 font-semibold cursor-pointer ${
                      m.is_active ? "bg-emerald-500/15 text-emerald-300" : "bg-zinc-800 text-zinc-400"
                    }`}
                  >
                    {m.is_active ? "Active" : "Paused"}
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="trc-card space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-amber-100">
            High-Follower Audit Watchlist
          </h2>
          <div className="max-h-72 space-y-2 overflow-y-auto">
            {topAccounts.map((acc) => (
              <div
                key={String(acc.id)}
                className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs"
              >
                <span className="font-semibold text-zinc-200">
                  @{String(acc.username)} (Lv.{String(acc.player_level ?? 0)})
                </span>
                <span className="text-amber-300">
                  {String(acc.follower_count ?? 0)} followers · {String(acc.following_count ?? 0)} following
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="trc-card space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-amber-100">
            Follow Abuse Flags ({followAbuseFlags.length})
          </h2>
          {followAbuseFlags.length === 0 ? (
            <p className="text-xs text-zinc-400">No follow-churn flags raised.</p>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {followAbuseFlags.map((flag) => (
                <div
                  key={String(flag.id)}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs"
                >
                  <div>
                    <p className="font-semibold text-zinc-100">
                      {String(flag.flag_reason)} ({String(flag.event_count ?? 1)} events)
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      User: {String(flag.user_id)} · {String(flag.status)}
                    </p>
                  </div>
                  {flag.status === "open" && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          postAction(
                            { action: "review_follow_abuse", flagId: flag.id, status: "reviewed" },
                            "Flag marked reviewed.",
                          )
                        }
                        className="rounded-lg bg-amber-500/20 px-2.5 py-1 text-amber-200 cursor-pointer"
                      >
                        Review
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          postAction(
                            { action: "review_follow_abuse", flagId: flag.id, status: "dismissed" },
                            "Flag dismissed.",
                          )
                        }
                        className="rounded-lg bg-zinc-800 px-2.5 py-1 text-zinc-300 cursor-pointer"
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
            Recent Public Activity Events ({recentActivity.length})
          </h2>
          {recentActivity.length === 0 ? (
            <p className="text-xs text-zinc-400">No recent public activity events.</p>
          ) : (
            <div className="max-h-64 space-y-2 overflow-y-auto">
              {recentActivity.map((ev) => (
                <div
                  key={String(ev.id)}
                  className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs"
                >
                  <span className="truncate font-semibold text-zinc-200">{String(ev.title)}</span>
                  <span className="shrink-0 text-[11px] text-zinc-400">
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
