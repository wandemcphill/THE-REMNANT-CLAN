"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Coins, Crown, Eye, Flame, Plus, Search, ShieldCheck, Sparkles, Swords, Trophy } from "lucide-react";
import { HubTabs } from "@/components/ui/HubTabs";
import { SCRABBLE_RULESETS } from "@/lib/games/scrabble/constants";
import { listEnabledCheckersRulesets } from "@/lib/games/checkers/rulesets";
import { defaultSettings, type GameId, type GameSettings, type ProfileCard, type TicketRow } from "@/lib/board-games/model";
import type { RoomView } from "@/lib/board-games/service";
import { ScrabbleSoloView } from "./ScrabbleSoloView";
import { CheckersSoloView } from "./CheckersSoloView";
import { RoomsDiscoveryView } from "./RoomsDiscoveryView";
import { BoardMatchArena } from "./BoardMatchArena";
import { BoardLeaderboardView } from "./BoardLeaderboardView";
import { BoardStatsHistoryView } from "./BoardStatsHistoryView";
import { CreateRoomModal } from "./CreateRoomModal";
import { MatchmakingModal } from "./MatchmakingModal";
import { CheckersTournamentsView } from "./CheckersTournamentsView";
import { GameViewSwitch, useGameViewPreference } from "@/components/games/GameViewPreference";
import { useLiveGamePresence } from "@/components/games/LiveGamePresence";

interface ViewerContextPayload {
  signedIn: boolean;
  userId: string;
  profile: ProfileCard;
  walletBalance: number;
  realValueEnabled: boolean;
  settings: { scrabble: GameSettings; checkers: GameSettings };
  invites: Array<{ roomId: string; roomName: string; game: GameId; entryFee: number; ruleset: string; hostName: string }>;
  activeTicket?: TicketRow | null;
}

export function BoardGamesClient({
  game,
  segments,
  initialCode = "",
}: {
  game: GameId;
  segments: string[];
  initialCode?: string;
}) {
  const router = useRouter();
  const [head, ref] = segments;
  const view = !head ? "hub" : head;
  useLiveGamePresence(game, view === "solo" || (view === "match" && Boolean(ref)));
  const base = `/games/${game}`;

  const [ctx, setCtx] = useState<ViewerContextPayload>(() => ({
    signedIn: false,
    userId: "guest",
    profile: { userId: "guest", username: "guest", displayName: "Guest", avatarUrl: null, rating: 1500 },
    walletBalance: 0,
    realValueEnabled: false,
    settings: { scrabble: defaultSettings("scrabble"), checkers: defaultSettings("checkers") },
    invites: [],
    activeTicket: null,
  }));
  const [livePreviewRooms, setLivePreviewRooms] = useState<RoomView[]>([]);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showMatchmaking, setShowMatchmaking] = useState(false);
  const [selectedRulesetHub, setSelectedRulesetHub] = useState(
    game === "scrabble" ? "standard_english" : "english_american",
  );
  const [gateNotice, setGateNotice] = useState<string | null>(null);
  const { mode: checkersViewMode, choose: setCheckersViewMode, ready: checkersViewReady } = useGameViewPreference("checkers", "2d");

  const loadContext = useCallback(async () => {
    try {
      const res = await fetch("/api/board-games/context", { cache: "no-store" });
      if (res.status === 503) {
        const j = await res.json().catch(() => ({}));
        setGateNotice(j.error ?? "Scrabble and Checkers are currently paused on this deployment.");
        return;
      }
      const json = await res.json();
      if (json.ok) {
        setGateNotice(null);
        setCtx(json as ViewerContextPayload);
      }
    } catch {
      /* retain fallback until retry */
    }
  }, []);

  const loadLandingPreview = useCallback(async () => {
    try {
      const res = await fetch(`/api/board-games/rooms?game=${game}&status=all`, { cache: "no-store" });
      const json = await res.json();
      if (json.ok && Array.isArray(json.rooms)) {
        setLivePreviewRooms((json.rooms as RoomView[]).slice(0, 4));
      }
    } catch {
      /* ignore preview errors */
    }
  }, [game]);

  useEffect(() => {
    void loadContext();
  }, [loadContext]);

  useEffect(() => {
    if (view === "hub") void loadLandingPreview();
  }, [view, loadLandingPreview]);

  useEffect(() => {
    setSelectedRulesetHub(game === "scrabble" ? "standard_english" : "english_american");
  }, [game]);

  const activeSettings = ctx.settings[game];
  const siblingGame: GameId = game === "scrabble" ? "checkers" : "scrabble";

  async function respondToInvite(roomId: string, accept: boolean, targetGame: GameId) {
    const res = await fetch(`/api/board-games/rooms/${encodeURIComponent(roomId)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "respond", accept }),
    });
    const json = await res.json();
    await loadContext();
    if (accept && json.ok) {
      router.push(`/games/${targetGame}/rooms/${encodeURIComponent(roomId)}`);
    }
  }

  const checkersRules = listEnabledCheckersRulesets();

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <HubTabs
          ariaLabel={`${game} sections`}
          activeId={view === "spectate" ? "match" : view === "history" ? "stats" : view}
          tabs={[
            { id: "hub", label: "Home", href: base },
            { id: "solo", label: "Solo vs AI", href: `${base}/solo` },
            { id: "rooms", label: "Rooms & Matchmaking", href: `${base}/rooms` },
            ...(game === "checkers" ? [{ id: "tournaments", label: "Tournaments", href: `${base}/tournaments` }] : []),
            { id: "leaderboard", label: "Leaderboard", href: `${base}/leaderboard` },
            { id: "stats", label: "Stats & Replay", href: `${base}/stats` },
          ]}
        />

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {game === "checkers" && checkersViewReady ? <GameViewSwitch value={checkersViewMode} onChange={setCheckersViewMode} /> : null}
          {ctx.signedIn ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#D4A359]/40 bg-[#131820] px-3 py-1.5 font-mono text-[#F2D399]">
              <Coins className="h-3.5 w-3.5 text-[#D4A359]" />
              {ctx.walletBalance.toLocaleString()} TRC
            </span>
          ) : (
            <Link
              href={`/auth?mode=login&next=${encodeURIComponent(base)}`}
              className="rounded-full bg-[var(--trc-flame)] px-3.5 py-1.5 font-bold text-white"
            >
              Sign in to compete
            </Link>
          )}
          <Link
            href={`/games/${siblingGame}`}
            className="rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface)] px-3.5 py-1.5 font-semibold text-[var(--trc-ink)] hover:border-[#D4A359]"
          >
            Switch to {siblingGame === "scrabble" ? "Scrabble" : "Checkers"}
          </Link>
        </div>
      </div>

      {gateNotice ? (
        <div role="alert" className="rounded-2xl border border-amber-500/40 bg-amber-950/40 px-4 py-3 text-xs text-amber-100">
          {gateNotice}
        </div>
      ) : null}

      {/* Pending Private / Room Invites Banner */}
      {ctx.invites.length > 0 ? (
        <div className="space-y-2 rounded-2xl border border-[#D4A359]/45 bg-[#131820] p-4">
          <p className="text-xs font-bold uppercase tracking-wider text-[#D4A359]">Room Invitations</p>
          <div className="space-y-2">
            {ctx.invites.map((inv) => (
              <div key={inv.roomId} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0B0E14] px-3.5 py-2.5 text-xs">
                <span className="text-slate-200">
                  <strong>{inv.hostName}</strong> invited you to <strong>{inv.roomName}</strong> ({inv.game} ·{" "}
                  {inv.entryFee > 0 ? `${inv.entryFee} TRC` : "Free"})
                </span>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => void respondToInvite(inv.roomId, true, inv.game)}
                    className="rounded-md bg-emerald-600 px-3 py-1.5 font-semibold text-white"
                  >
                    Accept &amp; Open
                  </button>
                  <button
                    type="button"
                    onClick={() => void respondToInvite(inv.roomId, false, inv.game)}
                    className="rounded-md bg-white/10 px-3 py-1.5 text-slate-300"
                  >
                    Decline
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {view === "hub" ? (
        <div className="space-y-6">
          <section className="trc-card grid gap-6 rounded-3xl p-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
            <div className="space-y-4">
              <div className="inline-flex items-center gap-2 rounded-full border border-[#D4A359]/35 bg-[#D4A359]/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-[#D4A359]">
                {game === "scrabble" ? <Sparkles className="h-3.5 w-3.5" /> : <Crown className="h-3.5 w-3.5" />}
                <span>TRC Tabletop Suite · Verified Wallet &amp; Ratings</span>
              </div>
              <h2 className="font-display text-3xl font-bold text-white sm:text-4xl">
                {game === "scrabble" ? "Tournament Scrabble" : "Checkers & International Draughts"}
              </h2>
              <p className="max-w-2xl text-sm leading-relaxed text-slate-300">
                {game === "scrabble"
                  ? "Play on the official 15×15 premium grid with full cross-word scoring, 50-point bingo bonuses, blank letter assignment, and verified private letter racks. Compete free or wager TRC Coins through the authoritative clan escrow ledger."
                  : "Challenge rivals on 8×8 English Checkers or 10×10 International Draughts with flying kings, backward captures, and mandatory jump laws. Switch effortlessly between classic 2D boards and the 3D Three.js tabletop."}
              </p>

              <div className="flex flex-wrap gap-2.5 pt-1">
                <Link
                  href={`${base}/solo`}
                  className="inline-flex items-center gap-2 rounded-full bg-[var(--trc-flame)] px-5 py-2.5 text-sm font-bold text-white transition hover:brightness-110"
                >
                  <Flame className="h-4 w-4" /> Play Solo vs AI
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    if (!ctx.signedIn) {
                      router.push(`/auth?mode=login&next=${encodeURIComponent(`${base}/rooms`)}`);
                      return;
                    }
                    setShowMatchmaking(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-full bg-[#D4A359] px-5 py-2.5 text-sm font-bold text-[#0C0F14] transition hover:bg-[#E2B56E]"
                >
                  <Swords className="h-4 w-4" /> {game === "checkers" ? "Quick Match" : "Find Match"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (!ctx.signedIn) {
                      router.push(`/auth?mode=login&next=${encodeURIComponent(`${base}/rooms`)}`);
                      return;
                    }
                    setShowCreateModal(true);
                  }}
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-5 py-2.5 text-sm font-bold text-white transition hover:bg-white/10"
                >
                  <Plus className="h-4 w-4" /> Create Room
                </button>
                <Link
                  href={`${base}/rooms`}
                  className="inline-flex items-center gap-2 rounded-full border border-white/15 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-white/5"
                >
                  <Search className="h-4 w-4" /> Browse Tables
                </Link>
                {game === "checkers" ? (
                  <Link
                    href={`${base}/tournaments`}
                    className="inline-flex items-center gap-2 rounded-full border border-[#D4A359]/35 bg-[#D4A359]/10 px-4 py-2.5 text-sm font-semibold text-[#F2D399] hover:bg-[#D4A359]/15"
                  >
                    <Trophy className="h-4 w-4" /> Organise Tournament
                  </Link>
                ) : null}
              </div>
            </div>

            {/* Ruleset Selector & Economy Guarantees */}
            <div className="space-y-3 rounded-2xl border border-white/10 bg-[#0B0E14] p-4">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-300">Available Rulesets</h3>
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                  <ShieldCheck className="h-3.5 w-3.5" /> Server-Authoritative
                </span>
              </div>
              <div className="space-y-2">
                {game === "scrabble"
                  ? SCRABBLE_RULESETS.filter((r) => activeSettings.rulesets.includes(r.id)).map((r) => {
                      const picked = selectedRulesetHub === r.id;
                      const blocked = r.id === "nigerian_pack_scrabble" && !activeSettings.nigerianPackEnabled;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          disabled={blocked}
                          onClick={() => setSelectedRulesetHub(r.id)}
                          className={`w-full rounded-xl border p-3 text-left transition ${
                            picked ? "border-[#D4A359] bg-[#D4A359]/12" : "border-white/10 bg-[#131820] hover:border-white/25"
                          } disabled:opacity-45`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-white">{r.name}</span>
                            <span className="font-mono text-[10px] text-[#D4A359]">{r.validationMode === "challenge_enabled" ? "Challenge" : "Strict Auto"}</span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-400">{r.description}</p>
                        </button>
                      );
                    })
                  : checkersRules.filter((r) => activeSettings.rulesets.includes(r.id)).map((r) => {
                      const picked = selectedRulesetHub === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setSelectedRulesetHub(r.id)}
                          className={`w-full rounded-xl border p-3 text-left transition ${
                            picked ? "border-[#D4A359] bg-[#D4A359]/12" : "border-white/10 bg-[#131820] hover:border-white/25"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="text-xs font-bold text-white">{r.name}</span>
                            <span className="font-mono text-[10px] text-[#D4A359]">
                              {r.boardSize}×{r.boardSize}
                            </span>
                          </div>
                          <p className="mt-0.5 text-[11px] text-slate-400">{r.description}</p>
                        </button>
                      );
                    })}
              </div>
              <p className="text-[11px] text-slate-400">
                Buy-in range: {activeSettings.minBuyIn.toLocaleString()}–{activeSettings.maxBuyIn.toLocaleString()} TRC ·{" "}
                Platform fee {(activeSettings.commissionBps / 100).toFixed(1).replace(/\.0$/, "")}% · Free play always open.
              </p>
            </div>
          </section>

          {/* Live Broadcast & Open Rooms Snapshot */}
          <section className="space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="flex items-center gap-2 font-display text-lg font-bold text-white">
                <Trophy className="h-4 w-4 text-[#D4A359]" /> Open Tables &amp; Live Broadcasts
              </h3>
              <Link href={`${base}/rooms`} className="text-xs font-semibold text-[#D4A359] hover:underline">
                View all rooms →
              </Link>
            </div>
            {livePreviewRooms.length === 0 ? (
              <div className="rounded-2xl border border-white/10 bg-[#131820] p-6 text-center text-xs text-slate-400">
                No active tables right now. Launch a solo match or create a new room to challenge the clan!
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {livePreviewRooms.map((rm) => (
                  <div key={rm.id} className="flex items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#131820] p-4">
                    <div>
                      <p className="text-sm font-bold text-white">{rm.name}</p>
                      <p className="text-xs text-slate-400">
                        {rm.ruleset.replace(/_/g, " ")} · {rm.entryFee > 0 ? `${rm.entryFee} TRC` : "Free"} · {rm.seated}/{rm.maxPlayers}
                      </p>
                    </div>
                    {rm.status === "in_progress" && rm.matchId && rm.allowSpectators ? (
                      <Link
                        href={`${base}/spectate/${encodeURIComponent(rm.matchId)}`}
                        className="inline-flex items-center gap-1 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white"
                      >
                        <Eye className="h-3.5 w-3.5" /> Watch TV
                      </Link>
                    ) : (
                      <Link
                        href={`${base}/rooms/${encodeURIComponent(rm.id)}`}
                        className="rounded-lg bg-[#D4A359] px-3 py-1.5 text-xs font-semibold text-[#0C0F14]"
                      >
                        Open
                      </Link>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      ) : null}

      {view === "solo" && game === "scrabble" ? (
        <ScrabbleSoloView settings={ctx.settings.scrabble} viewerName={ctx.signedIn ? ctx.profile.displayName : "You"} />
      ) : null}

      {view === "solo" && game === "checkers" ? (
        <CheckersSoloView
          settings={ctx.settings.checkers}
          viewerName={ctx.signedIn ? ctx.profile.displayName : "You"}
          viewerUsername={ctx.signedIn ? ctx.profile.username : null}
          viewerAvatarUrl={ctx.signedIn ? ctx.profile.avatarUrl : null}
        />
      ) : null}

      {view === "tournaments" && game === "checkers" ? (
        <CheckersTournamentsView
          tournamentId={ref}
          initialCode={initialCode}
          signedIn={ctx.signedIn}
          viewerId={ctx.userId}
          rulesets={ctx.settings.checkers.rulesets}
          realValueEnabled={ctx.realValueEnabled}
          minBuyIn={ctx.settings.checkers.minBuyIn}
          maxBuyIn={ctx.settings.checkers.maxBuyIn}
        />
      ) : null}

      {view === "rooms" ? (
        <RoomsDiscoveryView
          defaultGame={game}
          roomId={ref}
          initialCode={initialCode}
          viewerId={ctx.userId}
          viewerRating={ctx.profile.rating}
          onOpenCreateRoom={() => {
            if (!ctx.signedIn) {
              router.push(`/auth?mode=login&next=${encodeURIComponent(`${base}/rooms`)}`);
              return;
            }
            setShowCreateModal(true);
          }}
          onOpenMatchmaking={() => {
            if (!ctx.signedIn) {
              router.push(`/auth?mode=login&next=${encodeURIComponent(`${base}/rooms`)}`);
              return;
            }
            setShowMatchmaking(true);
          }}
        />
      ) : null}

      {(view === "match" || view === "spectate") && ref ? (
        <BoardMatchArena
          game={game}
          matchId={ref}
          spectate={view === "spectate"}
          initialCode={initialCode}
          signedIn={ctx.signedIn}
          onBalanceRefresh={() => void loadContext()}
        />
      ) : null}

      {view === "leaderboard" ? <BoardLeaderboardView initialGame={game} signedIn={ctx.signedIn} /> : null}

      {view === "stats" || view === "history" ? <BoardStatsHistoryView initialGame={game} /> : null}

      {view !== "hub" &&
      view !== "solo" &&
      view !== "rooms" &&
      view !== "tournaments" &&
      view !== "match" &&
      view !== "spectate" &&
      view !== "leaderboard" &&
      view !== "stats" &&
      view !== "history" ? (
        <p className="text-sm text-[var(--trc-ink-muted)]">That page is not part of this table.</p>
      ) : null}

      {showCreateModal ? (
        <CreateRoomModal
          defaultGame={game}
          walletBalance={ctx.walletBalance}
          settings={ctx.settings}
          realValueEnabled={ctx.realValueEnabled}
          onClose={() => setShowCreateModal(false)}
          onCreated={(res) => {
            setShowCreateModal(false);
            void loadContext();
            if (res.matchId) {
              router.push(`/games/${res.game}/match/${encodeURIComponent(res.matchId)}`);
            } else {
              router.push(
                `/games/${res.game}/rooms/${encodeURIComponent(res.roomId)}${res.code ? `?code=${encodeURIComponent(res.code)}` : ""}`,
              );
            }
          }}
        />
      ) : null}

      {showMatchmaking ? (
        <MatchmakingModal
          defaultGame={game}
          walletBalance={ctx.walletBalance}
          viewerRating={ctx.profile.rating}
          settings={ctx.settings}
          realValueEnabled={ctx.realValueEnabled}
          initialTicket={ctx.activeTicket}
          onClose={() => setShowMatchmaking(false)}
          onMatched={(matchedGame, matchId) => {
            setShowMatchmaking(false);
            void loadContext();
            router.push(`/games/${matchedGame}/match/${encodeURIComponent(matchId)}`);
          }}
        />
      ) : null}
    </div>
  );
}
