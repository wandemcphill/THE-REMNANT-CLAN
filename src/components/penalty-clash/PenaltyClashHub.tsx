"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";
import { pcApi, type PcConfigView } from "./api";
import { CareerScreen } from "./CareerScreen";
import { usePaidFlow } from "./PaidFlow";
import { PlayScreen } from "./PlayScreen";
import { RecordsScreen } from "./RecordsScreen";
import { RoomsScreen } from "./RoomsScreen";
import { TeamScreen } from "./TeamScreen";
import { TournamentsScreen } from "./TournamentsScreen";
import { formatCoin } from "./ui";

const TABS = [
  { id: "play", label: "Play" },
  { id: "team", label: "My team" },
  { id: "career", label: "Career" },
  { id: "rooms", label: "Rooms" },
  { id: "tournaments", label: "Tournaments" },
  { id: "records", label: "Records" },
] as const;

type TabId = (typeof TABS)[number]["id"];

function HubInner() {
  const router = useRouter();
  const params = useSearchParams();
  const raw = params.get("tab");
  const tab: TabId = TABS.some((t) => t.id === raw) ? (raw as TabId) : "play";
  const [config, setConfig] = useState<PcConfigView | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadConfig = useCallback(async () => {
    const r = await pcApi<PcConfigView>("/config");
    if (r.ok) {
      setConfig(r.data);
      setError(null);
    } else setError(r.error);
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const paid = usePaidFlow({ balance: config?.balance ?? null, onPriceChanged: () => void loadConfig() });
  const go = useCallback((href: string) => router.push(href), [router]);

  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-[var(--trc-flame)]">TRC Arena</p>
        <h1 className="font-display text-2xl font-extrabold text-[var(--trc-ink)] sm:text-3xl">Penalty Clash</h1>
        <p className="max-w-2xl text-sm text-[var(--trc-ink-muted)]">
          Pick a corner, outguess the keeper. Server-decided shootouts in 3D with hidden picks, sudden death, rooms, career and tournaments.
        </p>
        {config && config.balance !== null ? (
          <p className="text-xs text-zinc-400">TRC Coin balance: <span className="font-semibold text-amber-200">{formatCoin(config.balance)}</span></p>
        ) : null}
      </header>

      <nav aria-label="Penalty Clash sections" className="flex gap-1 overflow-x-auto rounded-xl border border-white/10 bg-white/5 p-1">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-current={tab === t.id ? "page" : undefined}
            onClick={() => router.replace(`/penalty-clash?tab=${t.id}`)}
            className={`min-h-10 shrink-0 rounded-lg px-4 text-xs font-semibold transition ${tab === t.id ? "bg-[var(--trc-flame)] text-white" : "text-zinc-300 hover:text-white"}`}
          >
            {t.label}
          </button>
        ))}
      </nav>

      {error ? (
        <StatusBanner tone="error" title="Penalty Clash is unavailable" message={error} />
      ) : !config ? (
        <LoadingSkeleton rows={5} className="rounded-2xl" />
      ) : !config.enabled ? (
        <StatusBanner tone="warning" title="Penalty Clash is paused" message="Penalty Clash is temporarily switched off. Check back soon." />
      ) : (
        <>
          {tab === "team" ? (
            <TeamScreen />
          ) : (
            (() => {
              const props = { config, paid, refreshConfig: () => void loadConfig(), go };
              switch (tab) {
                case "career":
                  return <CareerScreen {...props} />;
                case "rooms":
                  return <RoomsScreen {...props} />;
                case "tournaments":
                  return <TournamentsScreen {...props} />;
                case "records":
                  return <RecordsScreen {...props} />;
                default:
                  return <PlayScreen {...props} />;
              }
            })()
          )}
          {paid.modal}
        </>
      )}
    </div>
  );
}

export function PenaltyClashHub() {
  return (
    <Suspense fallback={<LoadingSkeleton rows={5} className="rounded-2xl" />}>
      <HubInner />
    </Suspense>
  );
}
