import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Crown,
  Eye,
  FastForward,
  Play,
  ShieldAlert,
  Sparkles,
  Trophy,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { ARA_AVATAR_MAP } from '../../config/scoringConfig';
import { formatSignedPoints } from '../../engine/scoring';
import type {
  Tournament,
  TournamentMatch,
  TournamentRound,
} from '../types';

interface TournamentBracketViewProps {
  tournament: Tournament;
  viewerUserId: string;
  isSpectator: boolean;
  onPlayMatch: (match: TournamentMatch) => void;
  onWatchMatch: (match: TournamentMatch) => void;
  onSimulateRemainingRound: () => void;
  onSimulateEntireTournament: () => void;
  isBusy?: boolean;
}

const ZOOM_LEVELS = [0.75, 0.9, 1, 1.15] as const;

export const TournamentBracketView: React.FC<TournamentBracketViewProps> = ({
  tournament,
  viewerUserId,
  isSpectator,
  onPlayMatch,
  onWatchMatch,
  onSimulateRemainingRound,
  onSimulateEntireTournament,
  isBusy = false,
}) => {
  const [zoomIndex, setZoomIndex] = useState<number>(2); // 100%
  const [activeRoundFilter, setActiveRoundFilter] = useState<number | 'ALL'>('ALL');

  const bracket = tournament.bracket;
  const zoom = ZOOM_LEVELS[zoomIndex];

  const contestantById = useMemo(() => {
    const map = new Map<string, (typeof tournament.contestants)[number]>();
    for (const c of tournament.contestants) {
      map.set(c.id, c);
    }
    return map;
  }, [tournament.contestants]);

  const champion = useMemo(() => {
    if (!bracket?.championId) return null;
    return contestantById.get(bracket.championId) ?? null;
  }, [bracket?.championId, contestantById]);

  if (!bracket) {
    return (
      <div
        data-testid="bracket-pending-panel"
        className="trc-panel rounded-2xl p-6 text-center"
      >
        <Trophy className="mx-auto w-9 h-9 text-[#F5B731]/80" aria-hidden="true" />
        <h3 className="trc-display mt-3 text-lg font-extrabold text-white">
          Elimination Bracket Generates at Launch
        </h3>
        <p className="mt-1 text-sm text-slate-300 max-w-lg mx-auto">
          Once the organizer starts the tournament with at least 2 registered
          contestants, Round 1 heats and fair byes are seeded automatically and
          rules lock permanently.
        </p>
      </div>
    );
  }

  const currentRound = bracket.rounds.find(
    (r) => r.roundNumber === bracket.currentRoundNumber
  );
  const pendingMatchesInRound =
    currentRound?.matches.filter(
      (m) => m.status === 'READY' || m.status === 'LIVE'
    ) ?? [];
  const hasHumanPendingMatch = pendingMatchesInRound.some((m) =>
    m.participants.some((p) => p.contestantId === viewerUserId)
  );

  const visibleRounds: TournamentRound[] =
    activeRoundFilter === 'ALL'
      ? bracket.rounds
      : bracket.rounds.filter((r) => r.roundNumber === activeRoundFilter);

  return (
    <div data-testid="tournament-bracket-view" className="space-y-4">
      {/* Top Toolbar: Round Jump + Zoom + Demo Advance Controls */}
      <div className="trc-panel rounded-2xl p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setActiveRoundFilter('ALL')}
            className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
              activeRoundFilter === 'ALL'
                ? 'bg-[#F5B731] text-[#090F26]'
                : 'border border-white/10 bg-[#0B1434] text-slate-200 hover:border-sky-400/50'
            }`}
          >
            All Rounds ({bracket.rounds.length})
          </button>
          {bracket.rounds.map((round) => (
            <button
              key={round.roundNumber}
              type="button"
              onClick={() => setActiveRoundFilter(round.roundNumber)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold transition-colors whitespace-nowrap cursor-pointer ${
                activeRoundFilter === round.roundNumber
                  ? 'bg-sky-400 text-[#090F26]'
                  : 'border border-white/10 bg-[#0B1434] text-slate-200 hover:border-sky-400/50'
              }`}
            >
              {round.name}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Zoom Controls */}
          <div className="inline-flex items-center rounded-xl border border-white/15 bg-[#08102A] p-1">
            <button
              type="button"
              aria-label="Zoom out bracket"
              disabled={zoomIndex === 0}
              onClick={() => setZoomIndex((z) => Math.max(0, z - 1))}
              className="rounded-lg p-1.5 text-slate-200 hover:bg-white/10 disabled:opacity-40 cursor-pointer"
            >
              <ZoomOut className="w-4 h-4" aria-hidden="true" />
            </button>
            <span className="trc-mono px-2 text-xs font-bold text-slate-200">
              {Math.round(zoom * 100)}%
            </span>
            <button
              type="button"
              aria-label="Zoom in bracket"
              disabled={zoomIndex === ZOOM_LEVELS.length - 1}
              onClick={() =>
                setZoomIndex((z) => Math.min(ZOOM_LEVELS.length - 1, z + 1))
              }
              className="rounded-lg p-1.5 text-slate-200 hover:bg-white/10 disabled:opacity-40 cursor-pointer"
            >
              <ZoomIn className="w-4 h-4" aria-hidden="true" />
            </button>
          </div>

          {/* Round Simulation Controls (Demo Seeded Only — Hidden in Spectator Mode) */}
          {!isSpectator && tournament.isSeededDemo && tournament.status === 'LIVE' && pendingMatchesInRound.length > 0 && (
            <>
              <button
                type="button"
                data-testid="simulate-round-heats-btn"
                disabled={isBusy}
                onClick={onSimulateRemainingRound}
                className="inline-flex items-center gap-1.5 rounded-xl border border-sky-400/60 bg-[#0E2052] hover:bg-[#142B6B] px-3 py-2 text-xs font-extrabold text-sky-100 whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <FastForward className="w-3.5 h-3.5" aria-hidden="true" />
                <span>
                  {hasHumanPendingMatch
                    ? 'Simulate Other Heats'
                    : 'Simulate Round Heats'}
                </span>
              </button>
              <button
                type="button"
                data-testid="simulate-all-rounds-btn"
                disabled={isBusy}
                onClick={onSimulateEntireTournament}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-[#2C1E0B] hover:bg-[#3B280F] px-3 py-2 text-xs font-extrabold text-[#FDE68A] whitespace-nowrap cursor-pointer disabled:opacity-50"
              >
                <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Fast-Forward to Champion</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Scrollable Horizontal Bracket Canvas */}
      <div className="overflow-x-auto pb-3 -mx-1 px-1">
        <div
          className="inline-flex items-start gap-5 min-w-full origin-top-left transition-transform duration-150"
          style={{
            transform: `scale(${zoom})`,
            width: `${100 / zoom}%`,
          }}
        >
          {visibleRounds.map((round) => {
            const byeContestants = round.byeContestantIds
              .map((id) => contestantById.get(id))
              .filter(Boolean);

            return (
              <section
                key={round.roundNumber}
                data-testid={`bracket-round-${round.roundNumber}`}
                aria-label={round.name}
                className="w-[310px] sm:w-[335px] shrink-0 space-y-3"
              >
                {/* Round Column Header */}
                <div className="rounded-xl border border-white/15 bg-[#0C173E]/95 px-3.5 py-2.5 flex items-center justify-between gap-2">
                  <div>
                    <div className="text-[11px] font-bold uppercase tracking-[0.16em] text-[#F5B731]">
                      Round {round.roundNumber}
                    </div>
                    <h3 className="trc-display text-sm font-extrabold text-white">
                      {round.name}
                    </h3>
                  </div>
                  <span className="trc-mono text-xs text-slate-300">
                    {round.matches.length}{' '}
                    {round.matches.length === 1 ? 'heat' : 'heats'}
                  </span>
                </div>

                {/* Fair Byes Strip */}
                {byeContestants.length > 0 && (
                  <div className="rounded-xl border border-emerald-400/35 bg-[#092424]/90 px-3 py-2.5">
                    <div className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-emerald-300">
                      Fair Bye — Auto-Advanced ({byeContestants.length})
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {byeContestants.map((c) => {
                        if (!c) return null;
                        return (
                          <span
                            key={c.id}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[#081529] px-2 py-1 text-xs font-semibold text-emerald-100"
                          >
                            <img
                              src={ARA_AVATAR_MAP[c.avatarId]?.src}
                              alt=""
                              className="h-4 w-4 rounded-full object-cover"
                            />
                            <span>{c.displayName}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Match Cards */}
                <div className="space-y-3">
                  {round.matches.map((match) => {
                    const isUserInMatch =
                      !isSpectator &&
                      match.participants.some(
                        (p) => p.contestantId === viewerUserId
                      );
                    const isPlayable =
                      isUserInMatch &&
                      (match.status === 'READY' || match.status === 'LIVE');
                    const isWatchable =
                      tournament.settings.allowSpectators &&
                      (match.status === 'READY' || match.status === 'LIVE');

                    return (
                      <article
                        key={match.id}
                        data-testid={`bracket-match-${match.id}`}
                        className={`rounded-2xl border p-3.5 transition-colors ${
                          match.isFinal
                            ? 'border-[#F5B731]/70 bg-[#1B1732]/95'
                            : isPlayable
                              ? 'border-sky-400 bg-[#0E1F4F]/95'
                              : match.status === 'COMPLETED'
                                ? 'border-white/12 bg-[#0A1330]/92'
                                : 'border-white/15 bg-[#0D183D]/95'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 pb-2 border-b border-white/10">
                          <div className="min-w-0">
                            <div className="text-xs font-extrabold text-white truncate">
                              {match.label}
                            </div>
                            <div className="text-[11px] text-slate-400">
                              Top {match.advancingSlots} advance ·{' '}
                              {match.participants.length} seats
                            </div>
                          </div>
                          <span
                            className={`text-[10px] font-extrabold uppercase tracking-wider ${
                              match.status === 'COMPLETED'
                                ? 'text-emerald-300'
                                : match.status === 'LIVE'
                                  ? 'text-[#F5B731]'
                                  : 'text-sky-300'
                            }`}
                          >
                            {match.status}
                          </span>
                        </div>

                        {/* Participants Table */}
                        <div className="mt-2 space-y-1.5">
                          {match.participants.map((p) => {
                            const avatarSrc = ARA_AVATAR_MAP[p.avatarId]?.src;
                            const isSelf = p.contestantId === viewerUserId;
                            return (
                              <div
                                key={p.contestantId}
                                className={`flex items-center justify-between gap-2 rounded-xl px-2.5 py-1.5 text-xs ${
                                  p.advanced
                                    ? 'bg-emerald-500/15 border border-emerald-400/35'
                                    : p.eliminated
                                      ? 'bg-[#070D22]/85 opacity-70'
                                      : isSelf
                                        ? 'bg-sky-500/15 border border-sky-400/40'
                                        : 'bg-[#08102A]/90'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <img
                                    src={avatarSrc}
                                    alt=""
                                    className="h-6 w-6 rounded-full object-cover shrink-0 border border-white/15"
                                  />
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-1.5">
                                      <span
                                        className={`font-bold truncate ${
                                          p.eliminated
                                            ? 'text-slate-400 line-through'
                                            : 'text-white'
                                        }`}
                                      >
                                        {p.displayName}
                                      </span>
                                      {isSelf && (
                                        <span className="text-[10px] font-extrabold text-sky-300">
                                          YOU
                                        </span>
                                      )}
                                      {p.tieBreakerWon && (
                                        <span className="text-[10px] font-extrabold text-[#F5B731]">
                                          SD
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[10px] text-slate-400">
                                      Seed #{p.seed}
                                      {p.advanced
                                        ? ' · Advanced'
                                        : p.eliminated
                                          ? ' · Eliminated'
                                          : ''}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {match.status === 'COMPLETED' ? (
                                    <>
                                      <span
                                        className={`trc-mono font-extrabold ${
                                          p.score < 0
                                            ? 'text-[#F97360]'
                                            : p.advanced
                                              ? 'text-emerald-300'
                                              : 'text-slate-200'
                                        }`}
                                      >
                                        {p.score >= 0
                                          ? `${p.score}`
                                          : formatSignedPoints(p.score)}
                                      </span>
                                      {p.advanced && (
                                        <CheckCircle2
                                          className="w-3.5 h-3.5 text-emerald-400"
                                          aria-hidden="true"
                                        />
                                      )}
                                    </>
                                  ) : (
                                    <span className="trc-mono text-[11px] text-slate-400">
                                      —
                                    </span>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        {match.suddenDeathPlayed && (
                          <div className="mt-2 flex items-center gap-1.5 text-[11px] font-semibold text-[#FDE68A]">
                            <ShieldAlert className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {match.suddenDeathNote ??
                                'Decided by Sudden-Death tie-breaker'}
                            </span>
                          </div>
                        )}

                        {/* Match Actions */}
                        {(isPlayable || isWatchable) && (
                          <div className="mt-3 pt-2.5 border-t border-white/10 flex flex-wrap gap-2">
                            {isPlayable && (
                              <button
                                type="button"
                                data-testid={`play-match-btn-${match.id}`}
                                onClick={() => onPlayMatch(match)}
                                className="trc-btn-gold flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-extrabold whitespace-nowrap cursor-pointer"
                              >
                                <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                                <span>Play My Match</span>
                              </button>
                            )}
                            {isWatchable && !isPlayable && (
                              <button
                                type="button"
                                data-testid={`watch-match-btn-${match.id}`}
                                onClick={() => onWatchMatch(match)}
                                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-xl border border-sky-400/60 bg-[#0D2152] hover:bg-[#142D6B] px-3 py-2 text-xs font-extrabold text-sky-100 whitespace-nowrap cursor-pointer"
                              >
                                <Eye className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Watch Heat (Spectator)</span>
                              </button>
                            )}
                          </div>
                        )}
                      </article>
                    );
                  })}
                </div>
              </section>
            );
          })}

          {/* Champion Trophy Column */}
          <section
            aria-label="Tournament Champion"
            className="w-[260px] shrink-0"
          >
            <div className="rounded-2xl border-2 border-[#F5B731]/70 bg-gradient-to-b from-[#2A1F0B]/95 to-[#121636]/95 p-5 text-center">
              <Crown
                className="mx-auto w-9 h-9 text-[#F5B731]"
                aria-hidden="true"
              />
              <div className="mt-2 text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#F5B731]">
                Tournament Champion
              </div>

              {champion ? (
                <div className="mt-4">
                  <img
                    src={ARA_AVATAR_MAP[champion.avatarId]?.src}
                    alt={champion.displayName}
                    className="mx-auto h-20 w-20 rounded-full object-cover border-2 border-[#F5B731] shadow-lg"
                  />
                  <div className="trc-display mt-3 text-lg font-extrabold text-white">
                    {champion.displayName}
                  </div>
                  <div className="mt-1 text-xs text-slate-300">
                    {champion.matchesWon} heat wins ·{' '}
                    <span className="trc-mono text-emerald-300 font-bold">
                      {champion.cumulativeScore} pts
                    </span>
                  </div>
                </div>
              ) : (
                <div className="mt-4 text-xs text-slate-300">
                  Awaiting Championship Final victor across{' '}
                  {bracket.totalEstimatedRounds} rounds.
                </div>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
