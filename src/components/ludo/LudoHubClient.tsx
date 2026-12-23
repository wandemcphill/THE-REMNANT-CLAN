"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Bot, Crown, History, Palette, Swords, Trophy, Users, BarChart3 } from "lucide-react";
import type { PublicConfig } from "@/lib/ludo/client/api";
import { GameViewSwitch, useGameViewPreference } from "@/components/games/GameViewPreference";
import type { LudoTabId } from "@/lib/ludo/client/tabs";
import { ComputerTab } from "./hub/ComputerTab";
import { QuickPlayTab } from "./hub/QuickPlayTab";
import { RoomsTab } from "./hub/RoomsTab";
import { StatsTab } from "./hub/StatsTab";
import { ThemesTab } from "./hub/ThemesTab";
import { TournamentsTab } from "./hub/TournamentsTab";
import { api } from "./hub/shared";

export const LUDO_TABS = [
  { id: "quick", label: "Quick Play", icon: Swords, needsAuth: true },
  { id: "computer", label: "Play Computer", icon: Bot, needsAuth: false },
  { id: "rooms", label: "Private Rooms", icon: Users, needsAuth: true },
  { id: "tournaments", label: "Tournaments", icon: Trophy, needsAuth: true },
  { id: "themes", label: "Themes", icon: Palette, needsAuth: true },
  { id: "stats", label: "Statistics", icon: BarChart3, needsAuth: true },
  { id: "history", label: "Match History", icon: History, needsAuth: true },
] as const;
export function LudoHubClient({ isAuthenticated, initialEnabled, initialTab }: { isAuthenticated: boolean; initialEnabled: boolean; initialTab: LudoTabId }) {
  const [tab, setTab] = useState<LudoTabId>(isAuthenticated ? initialTab : "computer");
  const [enabled, setEnabled] = useState(initialEnabled);
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const { mode: viewMode, choose: setViewMode, ready: viewPreferenceReady } = useGameViewPreference("ludo", "3d");

  useEffect(() => {
    let alive = true;
    void api.config().then((r) => {
      if (!alive || !r.ok) return;
      setConfig(r);
      setEnabled(r.enabled);
    });
    return () => {
      alive = false;
    };
  }, []);

  const choose = (id: LudoTabId) => {
    setTab(id);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", id);
    window.history.replaceState(null, "", url);
  };

  if (!enabled) {
    return (
      <section className="trc-sheet space-y-2 rounded-2xl p-5">
        <h2 className="text-lg font-bold">Ludo 3D is not switched on yet</h2>
        <p className="text-sm text-[var(--trc-ink-muted)]">The game is deployed but disabled on this server (TRC_LUDO_ENABLED is off). Check back soon.</p>
      </section>
    );
  }

  const current = LUDO_TABS.find((t) => t.id === tab)!;
  return (
    <div className="space-y-5">
      <section className="trc-sheet flex flex-wrap items-center gap-3 rounded-2xl p-4 text-sm text-[var(--trc-ink-muted)] sm:p-5">
        <Crown className="h-5 w-5 text-amber-300" aria-hidden />
        <p className="min-w-0 flex-1">
          Traditional Nigerian Ludo. Dice are rolled and every move is checked on the TRC server, so nobody can cheat.
          {config && !config.realValueEnabled ? " Paid features are currently off: rooms, tournaments and theme purchases cost nothing and no TRC Coin moves." : ""}
        </p>
        {viewPreferenceReady ? <GameViewSwitch value={viewMode} onChange={setViewMode} /> : null}
      </section>

      <nav aria-label="Ludo sections" className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1">
        {LUDO_TABS.map((t) => {
          const Icon = t.icon;
          const active = t.id === tab;
          const locked = t.needsAuth && !isAuthenticated;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => choose(t.id)}
              aria-current={active ? "page" : undefined}
              className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition ${
                active ? "border-amber-300/70 bg-amber-300/15 text-amber-200" : "border-white/10 bg-black/20 text-[var(--trc-ink-muted)] hover:border-white/30"
              } ${locked ? "opacity-60" : ""}`}
            >
              <Icon className="h-4 w-4" aria-hidden />
              {t.label}
            </button>
          );
        })}
      </nav>

      {current.needsAuth && !isAuthenticated ? (
        <section className="trc-sheet space-y-2 rounded-2xl p-5 text-sm">
          <p className="font-bold">Sign in to use {current.label}.</p>
          <p className="text-[var(--trc-ink-muted)]">Online play, rooms, tournaments, themes and statistics are tied to your TRC account. You can still play the computer without one.</p>
          <Link href={`/auth?mode=login&next=${encodeURIComponent("/ludo")}`} className="trc-gold-btn inline-flex min-h-10 items-center rounded-xl px-4 text-xs font-bold">
            Sign in
          </Link>
        </section>
      ) : tab === "quick" ? (
        <QuickPlayTab config={config} />
      ) : tab === "computer" ? (
        <ComputerTab config={config} />
      ) : tab === "rooms" ? (
        <RoomsTab config={config} />
      ) : tab === "tournaments" ? (
        <TournamentsTab config={config} />
      ) : tab === "themes" ? (
        <ThemesTab />
      ) : tab === "stats" ? (
        <StatsTab view="stats" />
      ) : (
        <StatsTab view="history" />
      )}
    </div>
  );
}
