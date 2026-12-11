"use client";

import { useCallback, useEffect, useState } from "react";

export function AdminMessagingDeskClient() {
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<Record<string, unknown> | null>(null);
  const [products, setProducts] = useState<Array<Record<string, unknown>>>([]);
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
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs font-semibold text-amber-200">
          {feedback}
        </div>
      )}

      {reconciliation && (
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-4">
          <div className="trc-card rounded-2xl p-4">
            <p className="text-[11px] uppercase text-zinc-400">Ledger Balanced</p>
            <p className="mt-1 text-xl font-extrabold text-emerald-300">
              {reconciliation.balanced ? "VERIFIED TRUE" : "CHECK AUDIT"}
            </p>
          </div>
          <div className="trc-card rounded-2xl p-4">
            <p className="text-[11px] uppercase text-zinc-400">DM Escrow Held</p>
            <p className="mt-1 text-xl font-extrabold text-amber-300">
              {Number(reconciliation.dm_escrow ?? 0).toLocaleString()} TRC
            </p>
          </div>
          <div className="trc-card rounded-2xl p-4">
            <p className="text-[11px] uppercase text-zinc-400">Real Supply Burned</p>
            <p className="mt-1 text-xl font-extrabold text-rose-300">
              {Number(reconciliation.burned_supply ?? 0).toLocaleString()} TRC
            </p>
          </div>
          <div className="trc-card rounded-2xl p-4">
            <p className="text-[11px] uppercase text-zinc-400">Unclassified Balance</p>
            <p className="mt-1 text-xl font-extrabold text-zinc-100">
              {Number(reconciliation.other_non_contra ?? 0)}
            </p>
          </div>
        </section>
      )}

      {config && (
        <section className="trc-card space-y-4 rounded-2xl p-5">
          <h2 className="text-base font-bold text-amber-100">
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
              ["timed_pass_days", "Pass Days"],
              ["request_expiry_hours", "Req Expiry Hrs"],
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
            onClick={() => postAction({ action: "update_config", ...config }, "Saved DM access config.")}
            className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-400"
          >
            Save Thresholds
          </button>
        </section>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="trc-card space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-amber-100">Paid DM Unlock Products</h2>
          <div className="space-y-2">
            {products.map((p) => (
              <div
                key={String(p.code)}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/60 px-3 py-2 text-xs"
              >
                <div>
                  <p className="font-semibold text-zinc-100">{String(p.title)}</p>
                  <p className="text-[11px] text-zinc-400">
                    {String(p.recipient_slots)} slot(s) · {String(p.duration_type)} ·{" "}
                    {String(p.price_trc)} TRC
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    postAction(
                      { action: "update_product", code: p.code, is_active: !p.is_active },
                      "Updated DM pass availability.",
                    )
                  }
                  className={`rounded-lg px-2.5 py-1 font-semibold ${
                    p.is_active ? "bg-emerald-500/15 text-emerald-300" : "bg-zinc-800 text-zinc-400"
                  }`}
                >
                  {p.is_active ? "Active" : "Disabled"}
                </button>
              </div>
            ))}
          </div>
        </section>

        <section className="trc-card space-y-3 rounded-2xl p-5">
          <h2 className="text-base font-bold text-amber-100">DM Abuse Reports ({reports.length})</h2>
          {reports.length === 0 ? (
            <p className="text-xs text-zinc-400">No abuse reports submitted.</p>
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
