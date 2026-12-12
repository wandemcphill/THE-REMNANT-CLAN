"use client";

import { useCallback, useEffect, useState } from "react";
import { EmptyState, LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";
import { feedbackTone } from "@/lib/ui/feedback-tone";

export function AdminMessagingDeskClient() {
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  const [products, setProducts] = useState<Array<Record<string, unknown>>>([]);
  const [unlocks, setUnlocks] = useState<Array<Record<string, unknown>>>([]);
  const [reports, setReports] = useState<Array<Record<string, unknown>>>([]);
  const [reconciliation, setReconciliation] = useState<Record<string, unknown> | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/messaging", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (res.ok) {
        setConfig(json.config ?? null);
        setProducts(json.products ?? []);
        setUnlocks(json.unlocks ?? []);
        setReports(json.reports ?? []);
        setReconciliation(json.reconciliation ?? null);
      } else {
        setFeedback(json?.error ?? "Could not load messaging telemetry.");
      }
    } catch {
      setFeedback("Network error while loading messaging telemetry.");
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
      const res = await fetch("/api/admin/messaging", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = await res.json().catch(() => ({}));
      setFeedback(res.ok ? message : json?.error ?? "Update failed");
      if (res.ok) await load();
    } catch {
      setFeedback("Network error while updating messaging settings.");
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
              ["stage1_window_days", "Stage 1 Window (d)"],
              ["stage2_min_score", "Stage 2 Score"],
              ["stage2_quota", "Stage 2 Quota"],
              ["stage2_window_days", "Stage 2 Window (d)"],
              ["stage3_min_score", "Stage 3 Score"],
              ["stage3_quota", "Stage 3 Quota"],
              ["stage3_window_days", "Stage 3 Window (d)"],
              ["stage4_min_score", "Stage 4 Score"],
              ["stage4_min_player_level", "Stage 4 Min Lv"],
              ["stage4_min_gifter_tier", "Stage 4 Min Tier"],
              ["timed_pass_days", "Timed Pass Days"],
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
              disabled={busy}
              onClick={() => void postAction({ action: "update_config", ...config }, "Saved DM access config.")}
              className="trc-btn-primary rounded-xl px-4 py-2 text-xs font-bold disabled:opacity-50"
            >
              {busy ? "Saving..." : "Save Thresholds"}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void postAction(
                  { action: "expire_stale_requests" },
                  "Swept stale unaccepted requests & restored expired escrow/slots.",
                )
              }
              className="trc-btn-quiet rounded-xl px-4 py-2 text-xs font-bold cursor-pointer disabled:opacity-50"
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
                    disabled={busy}
                    onClick={() =>
                      void postAction(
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
                    className="rounded-lg bg-[var(--trc-blue)]/15 border border-[var(--trc-blue)]/30 px-2.5 py-1 font-semibold text-[var(--trc-blue)] cursor-pointer disabled:opacity-50"
                  >
                    Save
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() =>
                      void postAction(
                        { action: "update_product", code: p.code, is_active: !p.is_active },
                        "Updated DM pass availability.",
                      )
                    }
                    className={`rounded-lg px-2.5 py-1 font-semibold cursor-pointer disabled:opacity-50 ${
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
            <div className="pt-3 border-t border-[var(--trc-border)] space-y-1.5">
              <p className="text-[11px] font-bold uppercase text-[var(--trc-ink-muted)]">
                Recent Paid Unlocks ({unlocks.length})
              </p>
              <div className="max-h-44 space-y-1.5 overflow-y-auto text-[11px]">
                {unlocks.slice(0, 12).map((u) => (
                  <div
                    key={String(u.id)}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-2.5 py-1.5"
                  >
                    <span className="font-medium text-[var(--trc-ink)]">
                      {u.buyer_username ? `@${String(u.buyer_username)}` : String(u.buyer_user_id ?? "").slice(0, 8)}
                      {" → "}
                      {u.recipient_username ? `@${String(u.recipient_username)}` : String(u.recipient_user_id ?? "").slice(0, 8)}
                      {" · "}
                      {String(u.duration_type)} · {Number(u.price_trc ?? 0)} TRC
                    </span>
                    <span className="text-[var(--trc-ink-muted)] capitalize">{String(u.status)}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        <section className="trc-sheet space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-[var(--trc-ink)]">DM Abuse Reports ({reports.length})</h2>
          {reports.length === 0 ? (
            <EmptyState
              variant="inline"
              title="No abuse reports submitted"
              description="Reported DM threads will appear here for staff action."
            />
          ) : (
            <div className="space-y-2">
              {reports.map((r) => (
                <div
                  key={String(r.id)}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-3 py-2.5 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-[var(--trc-ink)]">{String(r.reason)}</p>
                    <p className="text-[11px] text-[var(--trc-ink-muted)]">
                      {r.reporter_username ? `@${String(r.reporter_username)}` : "Member"} reported{" "}
                      {r.reported_username ? `@${String(r.reported_username)}` : "Member"} · Status: {String(r.status)}
                    </p>
                  </div>
                  {r.status === "open" && (
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void postAction(
                            { action: "review_report", reportId: r.id, status: "actioned" },
                            "Marked report actioned.",
                          )
                        }
                        className="rounded-lg border border-rose-500/35 bg-rose-500/15 px-2.5 py-1 font-semibold text-rose-300 cursor-pointer disabled:opacity-50"
                      >
                        Action
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() =>
                          void postAction(
                            { action: "review_report", reportId: r.id, status: "dismissed" },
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
      </div>
    </div>
  );
}
