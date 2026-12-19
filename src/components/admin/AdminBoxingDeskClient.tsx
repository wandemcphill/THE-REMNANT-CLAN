"use client";

import { useCallback, useEffect, useState } from "react";
import { LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";
import type {
  ChampionshipQualificationRecord,
  OfficialChampionshipRecord,
} from "@/lib/boxing/ecosystem-types";
import type { BoxingCatalogItem, BoxingSettings } from "@/lib/boxing/types";

export function AdminBoxingDeskClient() {
  const [settings, setSettings] = useState<BoxingSettings | null>(null);
  const [draft, setDraft] = useState<BoxingSettings | null>(null);
  const [catalog, setCatalog] = useState<BoxingCatalogItem[]>([]);
  const [championship, setChampionship] = useState<OfficialChampionshipRecord | null>(null);
  const [qualifiers, setQualifiers] = useState<ChampionshipQualificationRecord[]>([]);
  const [adjFighterId, setAdjFighterId] = useState("");
  const [adjRating, setAdjRating] = useState(1500);
  const [adjReason, setAdjReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ tone: "success" | "error"; text: string } | null>(
    null,
  );

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/boxing", { cache: "no-store" });
      const json = await res.json();
      if (res.ok && json.settings) {
        setSettings(json.settings);
        setDraft(json.settings);
        setCatalog(json.catalog ?? []);
        setChampionship(json.championship?.championship ?? null);
        setQualifiers(json.championship?.qualifiers ?? []);
      } else {
        setFeedback({ tone: "error", text: json.error ?? "Failed loading boxing desk." });
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function saveSettings() {
    if (!draft) return;
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/boxing", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(draft),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ tone: "error", text: json.error ?? "Failed updating settings." });
      } else {
        setSettings(json.settings);
        setDraft(json.settings);
        setFeedback({ tone: "success", text: "TRC Boxing settings & feature gates saved." });
      }
    } finally {
      setBusy(false);
    }
  }

  async function updatePrice(itemId: string, nextPrice: number) {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/admin/boxing", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ itemId, priceTrc: nextPrice }),
      });
      const json = await res.json();
      if (!res.ok) {
        setFeedback({ tone: "error", text: json.error ?? "Price update failed." });
      } else {
        setFeedback({ tone: "success", text: `Updated price for ${itemId}.` });
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  if (loading || !draft) return <LoadingSkeleton />;

  return (
    <div className="flex flex-col gap-4 text-slate-100">
      {feedback && (
        <StatusBanner tone={feedback.tone === "success" ? "success" : "error"} message={feedback.text} />
      )}

      <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
        <h2 className="text-sm font-black text-white">
          Feature Gates & Commercial Protection (Version {settings?.pricingVersion})
        </h2>
        <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          {(
            [
              ["enabled", "Boxing Feature Enabled"],
              ["pricesEnabled", "Show Shop Prices"],
              ["shopLivePurchasingEnabled", "Unlock Live TRC Coin Shop Purchasing"],
              ["tournamentsEnabled", "Free Tournaments Open"],
              ["paidTournamentsEnabled", "Real-Money Prize Tournaments (Keep Gated)"],
              ["onlinePvpEnabled", "Online PvP (Phase 3)"],
            ] as const
          ).map(([key, label]) => (
            <label
              key={key}
              className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900 p-2.5"
            >
              <span>{label}</span>
              <input
                type="checkbox"
                checked={Boolean(draft[key])}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.checked })}
              />
            </label>
          ))}
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={saveSettings}
          className="mt-3 rounded-xl bg-amber-500 px-4 py-2 text-xs font-black text-slate-950"
        >
          Save Feature Gates
        </button>
      </div>

      <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
        <h2 className="text-sm font-black text-white">Server-Authoritative Shop Catalogue Pricing</h2>
        <div className="mt-3 grid grid-cols-1 gap-2 md:grid-cols-2">
          {catalog.map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900 p-2.5 text-xs"
            >
              <div>
                <div className="font-bold text-white">{item.name}</div>
                <div className="text-[11px] text-slate-400">
                  {item.id} · {item.category}
                </div>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="number"
                  min={0.5}
                  step={0.5}
                  defaultValue={item.priceTrc}
                  onBlur={(e) => {
                    const val = Number(e.target.value);
                    if (val > 0 && val !== item.priceTrc) updatePrice(item.id, val);
                  }}
                  className="w-20 rounded border border-slate-700 bg-slate-950 px-2 py-1 text-right text-white"
                />
                <span className="text-slate-400">TRC</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Platform-Controlled Official Heavyweight Championship Controls */}
      {championship && (
        <div className="rounded-2xl border border-amber-500/40 bg-slate-950 p-4 text-xs">
          <h2 className="text-sm font-black text-amber-300">
            Official Heavyweight Championship Control — {championship.seasonName} ({championship.status})
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {(
              [
                "registration_open",
                "qualifying",
                "finalists_confirmed",
                "in_progress",
                "completed",
              ] as const
            ).map((st) => (
              <button
                key={st}
                type="button"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  const r = await fetch("/api/boxing/championship", {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      championshipId: championship.id,
                      action: "set_status",
                      status: st,
                      reason: `Admin phase update to ${st}`,
                    }),
                  });
                  setBusy(false);
                  if (r.ok) {
                    setFeedback({ tone: "success", text: `Championship status set to ${st}.` });
                    load();
                  }
                }}
                className="rounded-lg bg-slate-900 px-2.5 py-1.5 font-bold hover:bg-slate-800"
              >
                Set: {st}
              </button>
            ))}
          </div>

          {qualifiers.length > 0 && (
            <div className="mt-3 space-y-2">
              {qualifiers.map((q) => (
                <div
                  key={q.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900 p-2.5"
                >
                  <span>
                    {q.fighterName} ({Math.round(q.rating)} rating, {q.proWins} wins) — {q.status}
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch("/api/boxing/championship", {
                          method: "PUT",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            championshipId: championship.id,
                            action: "approve_qualifier",
                            fighterId: q.fighterId,
                            reason: "Verified Heavyweight qualifier eligibility",
                          }),
                        });
                        load();
                      }}
                      className="rounded bg-emerald-600 px-2 py-1 font-bold text-white"
                    >
                      Approve Qualifier
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await fetch("/api/boxing/championship", {
                          method: "PUT",
                          headers: { "Content-Type": "application/json" },
                          body: JSON.stringify({
                            championshipId: championship.id,
                            action: "crown_champion",
                            fighterId: q.fighterId,
                            method: "UD",
                            endedRound: 12,
                            reason: "Verified official championship victory",
                          }),
                        });
                        load();
                      }}
                      className="rounded bg-amber-500 px-2 py-1 font-black text-slate-950"
                    >
                      Crown Champion
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Audited Rating Correction (Never silently edits match history) */}
      <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4 text-xs">
        <h2 className="text-sm font-black text-white">Audited Boxer Rating Correction</h2>
        <div className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-4">
          <input
            value={adjFighterId}
            onChange={(e) => setAdjFighterId(e.target.value)}
            placeholder="Fighter UUID..."
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
          />
          <input
            type="number"
            min={100}
            max={3500}
            value={adjRating}
            onChange={(e) => setAdjRating(Number(e.target.value))}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
          />
          <input
            value={adjReason}
            onChange={(e) => setAdjReason(e.target.value)}
            placeholder="Audit reason (>=5 chars)..."
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1.5 text-white"
          />
          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              const res = await fetch("/api/admin/boxing", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  action: "adjust_rating",
                  fighterId: adjFighterId,
                  newRating: adjRating,
                  reason: adjReason,
                }),
              });
              const j = await res.json();
              setBusy(false);
              setFeedback(
                res.ok
                  ? { tone: "success", text: `Updated rating cleanly with audit record.` }
                  : { tone: "error", text: j.error ?? "Failed." },
              );
            }}
            className="rounded-lg bg-slate-800 px-3 py-1.5 font-bold text-amber-300"
          >
            Apply Audited Adjustment
          </button>
        </div>
      </div>
    </div>
  );
}
