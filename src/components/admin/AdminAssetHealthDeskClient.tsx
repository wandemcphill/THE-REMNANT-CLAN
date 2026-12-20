"use client";

import { useEffect, useState } from "react";
import { getAssetHealthSnapshot, type RuntimeAssetHealthRecord } from "@/lib/assets/runtimeAssetHealth";

interface AssetHealthResponse {
  ok: boolean;
  games: Array<{
    id: string;
    name: string;
    classification: string;
    requiresExternal3DModels: boolean;
    publicPreviewSupported: boolean;
    requiresAdult18Plus: boolean;
    notes: string;
  }>;
  assets: Array<{
    id: string;
    displayName: string;
    category: string;
    games: string[];
    format: string;
    runtimeUrl: string | null;
    licenseStatus: string;
    required: boolean;
    auditStatus: string;
    fallbackPolicy: string;
  }>;
  latestAudit: {
    generatedAt: string | null;
    assetsChecked: number;
    assetsPassed: number;
    assetsFailed: number;
    mandatoryFailures: number;
    pendingDownloadCount: number;
  } | null;
}

export function AdminAssetHealthDeskClient() {
  const [data, setData] = useState<AssetHealthResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [filterGame, setFilterGame] = useState<string>("all");
  const [runtimeRecords, setRuntimeRecords] = useState<RuntimeAssetHealthRecord[]>([]);

  useEffect(() => {
    setRuntimeRecords(getAssetHealthSnapshot());
    fetch("/api/admin/asset-health")
      .then((res) => res.json())
      .then((json: AssetHealthResponse & { error?: string }) => {
        if (!json.ok) {
          setError(json.error || "Unable to load asset health registry.");
          return;
        }
        setData(json);
      })
      .catch(() => setError("Network error while loading asset health diagnostics."));
  }, []);

  if (error) {
    return (
      <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-4 text-sm text-rose-200">
        {error}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="rounded-xl border border-white/10 bg-neutral-900/60 p-6 text-sm text-neutral-300">
        Loading canonical TRC game asset register...
      </div>
    );
  }

  const filteredAssets =
    filterGame === "all"
      ? data.assets
      : data.assets.filter((a) => a.games.includes(filterGame));

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-5">
        <div className="rounded-xl border border-white/10 bg-neutral-900/80 p-4">
          <div className="text-xs uppercase tracking-wider text-neutral-400">Registered Games</div>
          <div className="mt-1 text-2xl font-bold text-white">{data.games.length}</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-neutral-900/80 p-4">
          <div className="text-xs uppercase tracking-wider text-neutral-400">Registered Assets</div>
          <div className="mt-1 text-2xl font-bold text-white">{data.assets.length}</div>
        </div>
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/30 p-4">
          <div className="text-xs uppercase tracking-wider text-emerald-300">Audit Passed</div>
          <div className="mt-1 text-2xl font-bold text-emerald-200">
            {data.latestAudit ? `${data.latestAudit.assetsPassed}/${data.latestAudit.assetsChecked}` : "—"}
          </div>
        </div>
        <div className="rounded-xl border border-amber-500/30 bg-amber-950/30 p-4">
          <div className="text-xs uppercase tracking-wider text-amber-300">Pending Download</div>
          <div className="mt-1 text-2xl font-bold text-amber-200">
            {data.latestAudit?.pendingDownloadCount ?? 0}
          </div>
        </div>
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/30 p-4">
          <div className="text-xs uppercase tracking-wider text-rose-300">Mandatory Failures</div>
          <div className="mt-1 text-2xl font-bold text-rose-200">
            {data.latestAudit?.mandatoryFailures ?? 0}
          </div>
        </div>
      </div>

      <section className="rounded-xl border border-white/10 bg-neutral-900/70 p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-white">Game Classifications</h2>
          <div className="flex items-center gap-2">
            <label htmlFor="asset-game-filter" className="text-xs text-neutral-400">
              Filter assets by game:
            </label>
            <select
              id="asset-game-filter"
              value={filterGame}
              onChange={(e) => setFilterGame(e.target.value)}
              className="rounded-lg border border-white/15 bg-neutral-950 px-3 py-1.5 text-xs text-white"
            >
              <option value="all">All Games ({data.assets.length})</option>
              {data.games.map((g) => (
                <option key={g.id} value={g.id}>
                  {g.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-xs text-neutral-200">
            <thead className="border-b border-white/10 text-neutral-400">
              <tr>
                <th className="py-2 pr-3">Game</th>
                <th className="py-2 pr-3">Classification</th>
                <th className="py-2 pr-3">External 3D</th>
                <th className="py-2 pr-3">Public Preview</th>
                <th className="py-2">18+ Gate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {data.games.map((g) => (
                <tr key={g.id}>
                  <td className="py-2 pr-3 font-medium text-white">{g.name}</td>
                  <td className="py-2 pr-3 font-mono text-amber-300">{g.classification}</td>
                  <td className="py-2 pr-3">{g.requiresExternal3DModels ? "Yes" : "Procedural / 2D"}</td>
                  <td className="py-2 pr-3">{g.publicPreviewSupported ? "Yes" : "No"}</td>
                  <td className="py-2">{g.requiresAdult18Plus ? "18+ Required" : "General"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-white/10 bg-neutral-900/70 p-4">
        <h2 className="text-base font-semibold text-white">
          Asset Register ({filteredAssets.length} items)
        </h2>
        <div className="mt-3 max-h-[420px] overflow-auto">
          <table className="w-full text-left text-xs text-neutral-200">
            <thead className="sticky top-0 border-b border-white/10 bg-neutral-950 text-neutral-400">
              <tr>
                <th className="py-2 pr-3">Asset ID</th>
                <th className="py-2 pr-3">Format</th>
                <th className="py-2 pr-3">Games</th>
                <th className="py-2 pr-3">Status</th>
                <th className="py-2 pr-3">License</th>
                <th className="py-2">Runtime URL</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {filteredAssets.map((a) => (
                <tr key={a.id}>
                  <td className="py-2 pr-3 font-mono text-white">{a.id}</td>
                  <td className="py-2 pr-3 uppercase text-neutral-400">{a.format}</td>
                  <td className="py-2 pr-3">{a.games.join(", ")}</td>
                  <td className="py-2 pr-3">
                    <span
                      className={
                        a.auditStatus === "PENDING_DOWNLOAD"
                          ? "rounded bg-amber-500/20 px-2 py-0.5 text-amber-300"
                          : a.auditStatus === "FAILED"
                            ? "rounded bg-rose-500/20 px-2 py-0.5 text-rose-300"
                            : "rounded bg-emerald-500/20 px-2 py-0.5 text-emerald-300"
                      }
                    >
                      {a.auditStatus}
                    </span>
                  </td>
                  <td className="py-2 pr-3 text-neutral-300">{a.licenseStatus}</td>
                  <td className="py-2 font-mono text-neutral-400">{a.runtimeUrl ?? "standalone-client"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {runtimeRecords.length > 0 && (
        <section className="rounded-xl border border-white/10 bg-neutral-900/70 p-4">
          <h2 className="text-base font-semibold text-white">
            Active Browser Session Telemetry ({runtimeRecords.length} events)
          </h2>
          <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-black/50 p-3 text-[11px] text-emerald-200">
            {JSON.stringify(runtimeRecords, null, 2)}
          </pre>
        </section>
      )}
    </div>
  );
}
