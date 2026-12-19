import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Coins,
  Copy,
  Crown,
  Eye,
  KeyRound,
  Lock,
  PauseCircle,
  Play,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Trophy,
  Unlock,
  UserCheck,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { ARA_AVATAR_MAP, QUIZ_ARENA_SCORING } from '../../config/scoringConfig';
import { CATEGORY_LABEL_MAP, DIFFICULTY_META } from '../../data/categories';
import { getStudioHost } from '../../engine/cosmetics';
import { formatSignedPoints } from '../../engine/scoring';
import {
  calculateEntryPaymentPreview,
  DEMO_ENTRY_DISCLAIMER,
  PLATFORM_COMMISSION_PERCENT,
} from '../prizePool';
import type { Tournament, TournamentMatch } from '../types';
import { buildCanonicalTournamentUrl } from '../roomLinks';
import { TournamentBracketView } from './TournamentBracketView';
import { TournamentRoomSharePanel } from './TournamentRoomSharePanel';

type LobbyTab = 'OVERVIEW' | 'BRACKET' | 'PRIZES_RULES' | 'RESULTS';

interface TournamentLobbyProps {
  tournament: Tournament;
  viewerUserId: string;
  isSpectator: boolean;
  isBusy: boolean;
  statusBanner: string | null;
  onBackToHub: () => void;
  onJoinClick: () => void;
  onCheckIn: () => void;
  onStartTournament: () => void;
  onTogglePauseRegistration: () => void;
  onToggleRoomLock: (lock: boolean) => void;
  onRotateRoomCode: () => void;
  onFillDemoContestants: (targetCount: number) => void;
  onCancelTournament: () => void;
  onPlayMatch: (match: TournamentMatch) => void;
  onWatchMatch: (match: TournamentMatch) => void;
  onSimulateRemainingRound: () => void;
  onSimulateEntireTournament: () => void;
  onSwitchToSpectator: () => void;
  oneTimeRoomCode?: string | null;
}

const MATCH_FORMAT_LABEL: Record<number, string> = {
  2: '1v1 Duel',
  3: '3-Player Heat',
  4: '4-Player Heat',
  6: '6-Player Heat',
};

export const TournamentLobby: React.FC<TournamentLobbyProps> = ({
  tournament,
  viewerUserId,
  isSpectator,
  isBusy,
  statusBanner,
  onBackToHub,
  onJoinClick,
  onCheckIn,
  onStartTournament,
  onTogglePauseRegistration,
  onToggleRoomLock,
  onRotateRoomCode,
  onFillDemoContestants,
  onCancelTournament,
  onPlayMatch,
  onWatchMatch,
  onSimulateRemainingRound,
  onSimulateEntireTournament,
  onSwitchToSpectator,
  oneTimeRoomCode = null,
}) => {
  const [activeTab, setActiveTab] = useState<LobbyTab>(
    tournament.status === 'COMPLETED'
      ? 'RESULTS'
      : tournament.status === 'LIVE'
        ? 'BRACKET'
        : 'OVERVIEW'
  );
  const [rosterSearch, setRosterSearch] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showDemoOrganizerTools, setShowDemoOrganizerTools] = useState(false);

  const isTrueOrganizer = tournament.organizerId === viewerUserId;
  const canUseOrganizerControls =
    !isSpectator &&
    (isTrueOrganizer || (Boolean(tournament.isSeededDemo) && showDemoOrganizerTools));

  const userContestant = useMemo(
    () => tournament.contestants.find((c) => c.id === viewerUserId) ?? null,
    [tournament.contestants, viewerUserId]
  );

  const paymentPreview = useMemo(
    () =>
      calculateEntryPaymentPreview({
        entryType: tournament.settings.entryType,
        entryFeeCoins: tournament.settings.entryFeeCoins,
        registeredCount: tournament.contestants.length,
        maxCapacity: tournament.settings.maxCapacity,
        prizeDistribution: tournament.settings.prizeDistribution,
      }),
    [tournament]
  );

  const currentRound = tournament.bracket?.rounds.find(
    (r) => r.roundNumber === tournament.bracket?.currentRoundNumber
  );

  const userActiveMatch = useMemo(() => {
    if (!currentRound || isSpectator) return null;
    return (
      currentRound.matches.find(
        (m) =>
          (m.status === 'READY' || m.status === 'LIVE') &&
          m.participants.some((p) => p.contestantId === viewerUserId)
      ) ?? null
    );
  }, [currentRound, isSpectator, viewerUserId]);

  const firstWatchableMatch = useMemo(() => {
    if (!currentRound) return null;
    return (
      currentRound.matches.find(
        (m) => m.status === 'READY' || m.status === 'LIVE'
      ) ?? null
    );
  }, [currentRound]);

  const filteredContestants = useMemo(() => {
    const q = rosterSearch.trim().toLowerCase();
    if (!q) return tournament.contestants;
    return tournament.contestants.filter((c) =>
      c.displayName.toLowerCase().includes(q)
    );
  }, [rosterSearch, tournament.contestants]);

  const catMeta = CATEGORY_LABEL_MAP[tournament.settings.category];
  const diffMeta = DIFFICULTY_META[tournament.settings.difficulty];
  const modeLabel =
    tournament.settings.competitiveMode === 'SPEED_CHALLENGE'
      ? 'SPEED CHALLENGE'
      : tournament.settings.competitiveMode === 'ELADA_LADDER'
        ? 'Elada Match — Ladder Match'
        : 'Risk & Reward';
  const officialHost = getStudioHost(tournament.settings.officialHostId);

  const copyText = (key: string, value: string) => {
    try {
      navigator.clipboard?.writeText(value);
    } catch {
      // Ignore clipboard permission errors in sandboxed iframes
    }
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1800);
  };

  const inviteUrl = buildCanonicalTournamentUrl(tournament.inviteSlug);
  const spectatorUrl = buildCanonicalTournamentUrl(tournament.inviteSlug, {
    spectateToken:
      tournament.settings.visibility === 'PRIVATE'
        ? tournament.spectatorToken
        : undefined,
  });

  const remainingSeats = Math.max(
    0,
    tournament.settings.maxCapacity - tournament.contestants.length
  );

  return (
    <div
      data-testid="tournament-lobby"
      className="mx-auto w-full max-w-6xl space-y-4 pb-8"
    >
      {/* Prominent Read-Only SPECTATOR VIEW Banner */}
      {isSpectator && (
        <div
          data-testid="spectator-view-banner"
          role="status"
          className="rounded-2xl border-2 border-sky-400 bg-[#0B1E4E]/95 px-4 py-3 flex flex-wrap items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5">
            <Eye className="w-5 h-5 text-sky-300 shrink-0" aria-hidden="true" />
            <div>
              <div className="text-xs font-extrabold uppercase tracking-[0.18em] text-sky-300">
                SPECTATOR VIEW · READ-ONLY BROADCAST
              </div>
              <p className="text-xs sm:text-sm text-slate-200">
                You are watching this tournament room without contestant controls.
                {tournament.settings.isRoomLocked
                  ? ' Contestant room is locked with a 6-digit code — spectators do not need the code.'
                  : ''}
              </p>
            </div>
          </div>
          {firstWatchableMatch && tournament.status === 'LIVE' && (
            <button
              type="button"
              data-testid="spectator-watch-live-btn"
              onClick={() => onWatchMatch(firstWatchableMatch)}
              className="trc-btn-gold inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-extrabold whitespace-nowrap cursor-pointer"
            >
              <Eye className="w-4 h-4" aria-hidden="true" />
              <span>Watch Live Heat</span>
            </button>
          )}
        </div>
      )}

      {/* Room Header */}
      <header className="trc-panel-strong rounded-3xl p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            data-testid="lobby-back-to-hub"
            onClick={onBackToHub}
            className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#0A1332] hover:bg-[#111F4F] px-3.5 py-2 text-xs font-bold text-slate-200 whitespace-nowrap cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>Tournament Hub</span>
          </button>

          <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
            <span
              className={
                tournament.status === 'LIVE'
                  ? 'text-[#F5B731]'
                  : tournament.status === 'COMPLETED'
                    ? 'text-emerald-300'
                    : tournament.status === 'CANCELLED'
                      ? 'text-[#F97360]'
                      : 'text-sky-300'
              }
            >
              {tournament.status.replace('_', ' ')}
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="text-slate-200">{modeLabel}</span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="text-slate-200">
              {MATCH_FORMAT_LABEL[tournament.settings.matchFormat]}
            </span>
            {tournament.settings.isRoomLocked && (
              <>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="inline-flex items-center gap-1 text-amber-300">
                  <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                  LOCKED
                </span>
              </>
            )}
            {tournament.rulesLocked && (
              <>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span className="inline-flex items-center gap-1 text-emerald-300">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  Rules Locked
                </span>
              </>
            )}
          </div>
        </div>

        <div className="mt-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <h1 className="trc-display text-2xl sm:text-3xl font-extrabold text-white">
              {tournament.settings.title}
            </h1>
            <p className="mt-1 text-sm text-slate-300 max-w-3xl">
              {tournament.settings.description}
            </p>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-300">
              <span className="inline-flex items-center gap-1.5 font-semibold text-white">
                <img
                  src={ARA_AVATAR_MAP[tournament.organizerAvatarId]?.src}
                  alt=""
                  className="h-5 w-5 rounded-full object-cover border border-white/20"
                />
                Hosted by {tournament.organizerName}
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span>{catMeta?.label ?? tournament.settings.category}</span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span>
                {diffMeta.label} · {tournament.settings.questionsPerMatch} Qs/match
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="trc-mono font-bold text-sky-200">
                {tournament.contestants.length}/{tournament.settings.maxCapacity}{' '}
                contestants
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span>
                {tournament.settings.entryType === 'FREE'
                  ? 'Free Entry'
                  : `${tournament.settings.entryFeeCoins.toLocaleString()} Coins (DEMO) · Net Pool ${paymentPreview.netPrizePoolCoins.toLocaleString()}`}
              </span>
            </div>
          </div>

          {/* Primary Action Bar */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {!isSpectator &&
              !userContestant &&
              tournament.status === 'UPCOMING' &&
              remainingSeats > 0 && (
                <button
                  type="button"
                  data-testid="lobby-join-btn"
                  disabled={isBusy}
                  onClick={onJoinClick}
                  className="trc-btn-gold inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-extrabold whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  {tournament.settings.isRoomLocked ? (
                    <KeyRound className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <UserPlus className="w-4 h-4" aria-hidden="true" />
                  )}
                  <span>
                    {tournament.settings.isRoomLocked
                      ? 'Enter 6-Digit Code to Join'
                      : 'Join Tournament'}
                  </span>
                </button>
              )}

            {!isSpectator &&
              userContestant &&
              !userContestant.checkedIn &&
              tournament.status === 'UPCOMING' && (
                <button
                  type="button"
                  data-testid="lobby-checkin-btn"
                  disabled={isBusy}
                  onClick={onCheckIn}
                  className="inline-flex items-center gap-2 rounded-xl border border-emerald-400 bg-[#0D3832] hover:bg-[#124A43] px-4 py-2.5 text-sm font-extrabold text-emerald-100 whitespace-nowrap cursor-pointer"
                >
                  <UserCheck className="w-4 h-4" aria-hidden="true" />
                  <span>Check In Ready</span>
                </button>
              )}

            {userActiveMatch && tournament.status === 'LIVE' && (
              <button
                type="button"
                data-testid="lobby-enter-match-btn"
                onClick={() => onPlayMatch(userActiveMatch)}
                className="trc-btn-gold inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm font-extrabold whitespace-nowrap cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Enter My Live Match</span>
              </button>
            )}

            {!isSpectator &&
              tournament.settings.allowSpectators &&
              tournament.status === 'LIVE' &&
              !userActiveMatch &&
              firstWatchableMatch && (
                <button
                  type="button"
                  data-testid="lobby-watch-live-btn"
                  onClick={() => onWatchMatch(firstWatchableMatch)}
                  className="inline-flex items-center gap-2 rounded-xl border border-sky-400/65 bg-[#0D2152] hover:bg-[#142D6B] px-4 py-2.5 text-sm font-extrabold text-sky-100 whitespace-nowrap cursor-pointer"
                >
                  <Eye className="w-4 h-4" aria-hidden="true" />
                  <span>Watch Live Match</span>
                </button>
              )}

            {!isSpectator &&
              tournament.settings.allowSpectators &&
              tournament.status === 'UPCOMING' && (
                <button
                  type="button"
                  data-testid="lobby-switch-spectator-btn"
                  onClick={onSwitchToSpectator}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-[#0B1538] hover:bg-[#132257] px-3.5 py-2.5 text-xs font-bold text-slate-200 whitespace-nowrap cursor-pointer"
                >
                  <Eye className="w-4 h-4 text-sky-300" aria-hidden="true" />
                  <span>Preview Spectator View</span>
                </button>
              )}
          </div>
        </div>

        {/* Inline Feedback Banner */}
        {statusBanner && (
          <div
            role="status"
            className="mt-4 rounded-xl border border-sky-400/50 bg-[#0D1E4D] px-3.5 py-2.5 text-xs sm:text-sm font-semibold text-sky-100"
          >
            {statusBanner}
          </div>
        )}
      </header>

      {/* Canonical Shareable Room Link & Role Invitation Panel */}
      <TournamentRoomSharePanel
        tournament={tournament}
        isOrganizer={canUseOrganizerControls}
      />

      {/* Demo Organizer Toggle for Seeded Tournaments */}
      {!isSpectator && !isTrueOrganizer && tournament.isSeededDemo && (
        <div className="rounded-2xl border border-amber-400/35 bg-[#1D1628]/90 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-200">
            <strong className="text-[#FDE68A]">Demo Prototype Helper:</strong>{' '}
            Unlock organizer controls for this seeded room to test 60-player
            filling, code rotation, and tournament launch.
          </span>
          <button
            type="button"
            data-testid="toggle-demo-organizer-btn"
            onClick={() => setShowDemoOrganizerTools((v) => !v)}
            className="rounded-lg border border-amber-400/60 bg-[#2C1E0B] hover:bg-[#3A280F] px-3 py-1.5 font-extrabold text-[#FDE68A] whitespace-nowrap cursor-pointer"
          >
            {showDemoOrganizerTools
              ? 'Hide Organizer Controls'
              : 'Show Organizer Controls'}
          </button>
        </div>
      )}

      {/* Organizer Controls Panel (Strictly hidden in Spectator View) */}
      {canUseOrganizerControls && (
        <section
          data-testid="organizer-controls-panel"
          aria-label="Organizer room controls"
          className="trc-panel rounded-2xl border border-[#F5B731]/40 p-4 sm:p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#F5B731]">
                Organizer Room Controls
              </div>
              <p className="text-xs text-slate-300">
                Manage registration, 6-digit contestant lock code, invitations,
                and launch readiness. Scoring rules lock permanently once
                started.
              </p>
            </div>

            {tournament.status !== 'LIVE' &&
              tournament.status !== 'COMPLETED' &&
              tournament.status !== 'CANCELLED' && (
                <button
                  type="button"
                  data-testid="organizer-start-tournament-btn"
                  disabled={isBusy || tournament.contestants.length < 2}
                  onClick={onStartTournament}
                  className="trc-btn-gold inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-extrabold whitespace-nowrap cursor-pointer disabled:opacity-50"
                >
                  <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                  <span>
                    Start Tournament ({tournament.contestants.length} Entrants)
                  </span>
                </button>
              )}
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {/* 6-Digit Room Code Management (Organizer Only!) */}
            <div className="rounded-xl border border-white/10 bg-[#08102A]/95 p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-extrabold text-white">
                  Contestant Room Access
                </span>
                <span className="text-[11px] font-bold text-amber-300">
                  {tournament.settings.isRoomLocked ? 'LOCKED' : 'OPEN'}
                </span>
              </div>

              {tournament.settings.isRoomLocked && (tournament.settings.roomCode || oneTimeRoomCode) ? (
                <div className="flex items-center justify-between rounded-lg border border-amber-400/40 bg-[#1F170B] px-3 py-2">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-amber-200/80">
                      6-Digit Access Code (Private)
                    </div>
                    <div
                      data-testid="organizer-room-code-value"
                      className="trc-mono text-lg font-extrabold tracking-[0.22em] text-[#FDE68A]"
                    >
                      {oneTimeRoomCode ?? tournament.settings.roomCode}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      copyText('code', (oneTimeRoomCode ?? tournament.settings.roomCode) ?? '')
                    }
                    className="rounded-lg border border-white/15 bg-[#0C1536] px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer"
                  >
                    {copiedKey === 'code' ? 'Copied' : 'Copy'}
                  </button>
                </div>
              ) : tournament.settings.isRoomLocked ? (
                <div className="rounded-lg border border-amber-400/35 bg-[#1F170B]/70 px-3 py-2 text-[11px] text-amber-200">
                  Room code is salted-hashed at rest. Use <strong>Rotate Code</strong> below to generate &amp; display a fresh 6-digit code.
                </div>
              ) : null}

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="organizer-toggle-lock-btn"
                  disabled={isBusy}
                  onClick={() =>
                    onToggleRoomLock(!tournament.settings.isRoomLocked)
                  }
                  className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-white/15 bg-[#0E1B45] hover:bg-[#15265E] px-3 py-2 text-xs font-bold text-white whitespace-nowrap cursor-pointer"
                >
                  {tournament.settings.isRoomLocked ? (
                    <>
                      <Unlock className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Unlock Room</span>
                    </>
                  ) : (
                    <>
                      <Lock className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Lock w/ Code</span>
                    </>
                  )}
                </button>
                {tournament.settings.isRoomLocked && (
                  <button
                    type="button"
                    data-testid="organizer-rotate-code-btn"
                    disabled={isBusy}
                    onClick={onRotateRoomCode}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-amber-400/50 bg-[#2C1E0B] hover:bg-[#3A280F] px-3 py-2 text-xs font-bold text-[#FDE68A] whitespace-nowrap cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Rotate Code</span>
                  </button>
                )}
              </div>
            </div>

            {/* Invite & Spectator Share Links */}
            <div className="rounded-xl border border-white/10 bg-[#08102A]/95 p-3.5 space-y-2.5">
              <div className="text-xs font-extrabold text-white">
                Shareable Links
              </div>
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => copyText('invite', inviteUrl)}
                  className="w-full flex items-center justify-between gap-2 rounded-lg border border-white/15 bg-[#0E1B45] hover:bg-[#15265E] px-3 py-2 text-xs font-bold text-sky-100 cursor-pointer"
                >
                  <span className="truncate">
                    Contestant Invite ({tournament.inviteSlug})
                  </span>
                  {copiedKey === 'invite' ? (
                    <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                  ) : (
                    <Copy className="w-3.5 h-3.5 shrink-0" />
                  )}
                </button>

                {tournament.settings.allowSpectators && (
                  <button
                    type="button"
                    onClick={() => copyText('spectator', spectatorUrl)}
                    className="w-full flex items-center justify-between gap-2 rounded-lg border border-sky-400/40 bg-[#0B1C45] hover:bg-[#11275E] px-3 py-2 text-xs font-bold text-sky-200 cursor-pointer"
                  >
                    <span className="truncate">
                      Spectator Watch Link (Read-Only)
                    </span>
                    {copiedKey === 'spectator' ? (
                      <Check className="w-4 h-4 text-emerald-300 shrink-0" />
                    ) : (
                      <Copy className="w-3.5 h-3.5 shrink-0" />
                    )}
                  </button>
                )}
              </div>
            </div>

            {/* Demo Fill & Lifecycle */}
            <div className="rounded-xl border border-white/10 bg-[#08102A]/95 p-3.5 space-y-2.5">
              <div className="text-xs font-extrabold text-white">
                Roster &amp; Lifecycle
              </div>
              <div className="flex flex-wrap gap-2">
                {tournament.isSeededDemo && tournament.status === 'UPCOMING' && remainingSeats > 0 && (
                  <button
                    type="button"
                    data-testid="organizer-fill-demo-btn"
                    disabled={isBusy}
                    onClick={() =>
                      onFillDemoContestants(tournament.settings.maxCapacity)
                    }
                    className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg border border-emerald-400/50 bg-[#0D3430] hover:bg-[#124540] px-3 py-2 text-xs font-bold text-emerald-100 whitespace-nowrap cursor-pointer"
                  >
                    <Users className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      Fill Demo to {tournament.settings.maxCapacity}
                    </span>
                  </button>
                )}

                {(tournament.status === 'UPCOMING' ||
                  tournament.status === 'REGISTRATION_PAUSED') && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={onTogglePauseRegistration}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0E1B45] hover:bg-[#15265E] px-3 py-2 text-xs font-bold text-slate-200 whitespace-nowrap cursor-pointer"
                  >
                    <PauseCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      {tournament.status === 'REGISTRATION_PAUSED'
                        ? 'Reopen Reg'
                        : 'Pause Reg'}
                    </span>
                  </button>
                )}

                {(tournament.status === 'UPCOMING' ||
                  tournament.status === 'REGISTRATION_PAUSED') && (
                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={onCancelTournament}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#F97360]/50 bg-[#32121B] hover:bg-[#441824] px-3 py-2 text-xs font-bold text-[#FCA5A5] whitespace-nowrap cursor-pointer"
                  >
                    <XCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Cancel</span>
                  </button>
                )}

                {tournament.status === 'LIVE' && (
                  <p className="text-xs leading-relaxed text-emerald-200/90">
                    Tournament is <strong className="text-emerald-300">LIVE</strong> — roster, match format, and official scoring rules are permanently locked.
                  </p>
                )}

                {(tournament.status === 'COMPLETED' ||
                  tournament.status === 'CANCELLED') && (
                  <p className="text-xs leading-relaxed text-slate-300">
                    Tournament {tournament.status === 'COMPLETED' ? 'completed' : 'cancelled'} — final standings and rules are archived read-only.
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* Navigation Tabs */}
      <nav
        aria-label="Tournament sections"
        className="flex flex-wrap items-center gap-2 border-b border-white/10 pb-2"
      >
        {(
          [
            {
              id: 'OVERVIEW' as const,
              label: `Contestants (${tournament.contestants.length}/${tournament.settings.maxCapacity})`,
            },
            { id: 'BRACKET' as const, label: 'Elimination Bracket' },
            { id: 'PRIZES_RULES' as const, label: 'Rules & Prize Pool' },
            ...(tournament.result
              ? [{ id: 'RESULTS' as const, label: 'Final Results & Podium' }]
              : []),
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            data-testid={`lobby-tab-${tab.id.toLowerCase()}`}
            onClick={() => setActiveTab(tab.id)}
            className={`rounded-xl px-4 py-2 text-xs sm:text-sm font-extrabold transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === tab.id
                ? 'bg-[#F5B731] text-[#090F26]'
                : 'border border-white/10 bg-[#0B1434] text-slate-200 hover:border-sky-400/50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {/* TAB 1: Scalable 60-Player Competitor Roster */}
      {activeTab === 'OVERVIEW' && (
        <section className="trc-panel rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="trc-display text-lg font-extrabold text-white">
                Registered Competitors ({tournament.contestants.length} /{' '}
                {tournament.settings.maxCapacity})
              </h2>
              <p className="text-xs text-slate-300">
                {remainingSeats > 0
                  ? `${remainingSeats} open ${remainingSeats === 1 ? 'space' : 'spaces'} remaining`
                  : 'Tournament roster is at full capacity'}{' '}
                · Max 60 competitors supported
              </p>
            </div>

            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400"
                aria-hidden="true"
              />
              <input
                type="search"
                value={rosterSearch}
                onChange={(e) => setRosterSearch(e.target.value)}
                placeholder="Search competitor..."
                aria-label="Search registered competitors"
                className="w-full rounded-xl border border-white/15 bg-[#08102A] pl-9 pr-3 py-2 text-xs text-white placeholder:text-slate-400 focus:border-sky-400 focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 max-h-[520px] overflow-y-auto pr-1">
            {filteredContestants.map((c) => {
              const avatar = ARA_AVATAR_MAP[c.avatarId];
              const isSelf = c.id === viewerUserId;
              return (
                <div
                  key={c.id}
                  className={`flex items-center justify-between gap-2.5 rounded-xl border px-3 py-2.5 ${
                    isSelf
                      ? 'border-sky-400/70 bg-[#0E2052]/90'
                      : c.eliminatedInRound !== null
                        ? 'border-white/10 bg-[#070D22]/85 opacity-75'
                        : 'border-white/10 bg-[#0A1332]/90'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={avatar?.src}
                      alt=""
                      className="h-9 w-9 rounded-full object-cover border border-white/20 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-white truncate">
                          {c.displayName}
                        </span>
                        {isSelf && (
                          <span className="text-[10px] font-extrabold text-sky-300">
                            YOU
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Seed #{c.seed}
                        {c.isOrganizer ? ' · Organizer' : ''}
                        {c.isSimulated ? ' · Simulated' : ''}
                      </div>
                    </div>
                  </div>

                  <div className="text-right shrink-0">
                    {c.finalPlacement === 1 ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[#F5B731]">
                        <Crown className="w-3.5 h-3.5" aria-hidden="true" />
                        Champ
                      </span>
                    ) : c.eliminatedInRound !== null ? (
                      <span className="text-[11px] font-bold text-[#F97360]">
                        Out R{c.eliminatedInRound}
                      </span>
                    ) : c.checkedIn ? (
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-300">
                        <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Ready
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-400">Joined</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 2: Elimination Bracket */}
      {activeTab === 'BRACKET' && (
        <TournamentBracketView
          tournament={tournament}
          viewerUserId={viewerUserId}
          isSpectator={isSpectator}
          onPlayMatch={onPlayMatch}
          onWatchMatch={onWatchMatch}
          onSimulateRemainingRound={onSimulateRemainingRound}
          onSimulateEntireTournament={onSimulateEntireTournament}
          isBusy={isBusy}
        />
      )}

      {/* TAB 3: Rules & Simulated Coin Prize Pool */}
      {activeTab === 'PRIZES_RULES' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Official Mode Rules */}
          <section className="trc-panel rounded-2xl p-5 space-y-3">
            <h2 className="trc-display text-lg font-extrabold text-white">
              Official Arena Match Rules
            </h2>
            <p className="text-xs text-slate-300">
              Every match executes the official{' '}
              <strong className="text-white">{modeLabel}</strong> engine with
              zero alterations to question bank answers or scoring penalties.
              {tournament.rulesLocked
                ? ' Rules are permanently locked for this tournament.'
                : ''}
            </p>
            <dl className="space-y-2 text-xs">
              <div className="flex justify-between gap-2 rounded-xl bg-[#08102A] px-3 py-2">
                <dt className="text-slate-400">Official Tournament Host</dt>
                <dd className="font-bold text-[#FDE68A] text-right">
                  {officialHost.name} ({officialHost.archetype}) · Locked for All
                </dd>
              </div>
              {tournament.settings.competitiveMode === 'ELADA_LADDER' ? (
                <>
                  <div className="flex justify-between gap-2 rounded-xl bg-[#08102A] px-3 py-2">
                    <dt className="text-slate-400">Ladder &amp; Speed Points</dt>
                    <dd className="trc-mono font-bold text-emerald-300 text-right">
                      +1 Rung &amp; +200→0 pts · −1 Rung &amp; −150 pts (Goal Rung 12)
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 rounded-xl bg-[#08102A] px-3 py-2">
                    <dt className="text-slate-400">3-Stage Mechanics</dt>
                    <dd className="font-semibold text-white text-right">
                      Stage 1 (N×7, Skip) · Stage 2 (N×5 Rival Challenge) · Stage 3 (Simultaneous Sudden Death · {tournament.settings.responseDeadlineSeconds ?? QUIZ_ARENA_SCORING.responseDeadlineSeconds}s limit)
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 rounded-xl bg-[#08102A] px-3 py-2">
                    <dt className="text-slate-400">Advancement</dt>
                    <dd className="font-semibold text-white text-right">
                      {MATCH_FORMAT_LABEL[tournament.settings.matchFormat]} · Winner Only (Briefcase Claim at Rung 12)
                    </dd>
                  </div>
                </>
              ) : (
                <>
                  <div className="flex justify-between gap-2 rounded-xl bg-[#08102A] px-3 py-2">
                    <dt className="text-slate-400">Correct Answer</dt>
                    <dd className="trc-mono font-bold text-emerald-300 text-right">
                      +{QUIZ_ARENA_SCORING.correctAnswerBasePoints} pts (0–{QUIZ_ARENA_SCORING.fullPointsWindowSeconds}s), then −{QUIZ_ARENA_SCORING.pointsDecayPerSecond}/s (min 0)
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 rounded-xl bg-[#08102A] px-3 py-2">
                    <dt className="text-slate-400">Wrong Answer Penalty</dt>
                    <dd className="trc-mono font-bold text-[#F97360]">
                      −{QUIZ_ARENA_SCORING.wrongAnswerPenalty} pts (negative scores
                      allowed)
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 rounded-xl bg-[#08102A] px-3 py-2">
                    <dt className="text-slate-400">Mode Mechanics</dt>
                    <dd className="font-semibold text-white text-right">
                      {tournament.settings.competitiveMode === 'SPEED_CHALLENGE'
                        ? `Simultaneous answers · ${tournament.settings.responseDeadlineSeconds ?? QUIZ_ARENA_SCORING.responseDeadlineSeconds}s deadline · No Skip · Timeout = 0`
                        : `Simultaneous answers · ${tournament.settings.responseDeadlineSeconds ?? QUIZ_ARENA_SCORING.responseDeadlineSeconds}s deadline · Skip = 0 · Timeout = 0`}
                    </dd>
                  </div>
                  <div className="flex justify-between gap-2 rounded-xl bg-[#08102A] px-3 py-2">
                    <dt className="text-slate-400">Progression Format</dt>
                    <dd className="font-semibold text-white text-right">
                      {MATCH_FORMAT_LABEL[tournament.settings.matchFormat]} · Top{' '}
                      {tournament.settings.advancingPerMatch} advance · Sudden-Death
                      tie-breakers
                    </dd>
                  </div>
                </>
              )}
            </dl>
          </section>

          {/* Simulated Coin Pool & Platform Commission */}
          <section className="trc-panel rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="trc-display text-lg font-extrabold text-white">
                Entry &amp; Prize Pool Preview
              </h2>
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                SIMULATED DEMO
              </span>
            </div>

            {tournament.settings.entryType === 'FREE' ? (
              <div className="rounded-xl border border-emerald-400/35 bg-[#092424]/85 p-4 text-sm text-emerald-100">
                <strong>Free Entry Tournament</strong> — No entry fee, no coin
                pool, and no paid prizes. Compete for arena prestige and trophy
                placement!
              </div>
            ) : (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <div className="rounded-xl bg-[#08102A] p-3">
                    <div className="text-slate-400">Entry Fee (Demo)</div>
                    <div className="trc-mono mt-1 text-base font-extrabold text-white">
                      {paymentPreview.entryFeeCoins.toLocaleString()} Coins
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#08102A] p-3">
                    <div className="text-slate-400">Current Gross Pool</div>
                    <div className="trc-mono mt-1 text-base font-extrabold text-sky-200">
                      {paymentPreview.grossPoolCoins.toLocaleString()} Coins
                    </div>
                  </div>
                  <div className="rounded-xl bg-[#08102A] p-3">
                    <div className="text-slate-400">
                      Platform Commission ({PLATFORM_COMMISSION_PERCENT}% Fixed)
                    </div>
                    <div className="trc-mono mt-1 text-base font-extrabold text-amber-300">
                      −{paymentPreview.platformCommissionCoins.toLocaleString()}{' '}
                      Coins
                    </div>
                  </div>
                  <div className="rounded-xl border border-emerald-400/40 bg-[#0A2927] p-3">
                    <div className="text-emerald-200">
                      Estimated Net Prize Pool
                    </div>
                    <div className="trc-mono mt-1 text-base font-extrabold text-emerald-300">
                      {paymentPreview.netPrizePoolCoins.toLocaleString()} Coins
                    </div>
                  </div>
                </div>

                <div className="space-y-1.5">
                  {paymentPreview.payoutsByRank.map((tier) => (
                    <div
                      key={tier.rank}
                      className="flex items-center justify-between rounded-xl bg-[#08102A] px-3 py-2 text-xs"
                    >
                      <span className="font-bold text-white">
                        {tier.label} ({tier.percentage}%)
                      </span>
                      <span className="trc-mono font-extrabold text-[#FDE68A] inline-flex items-center gap-1">
                        <Coins className="w-3.5 h-3.5" aria-hidden="true" />
                        {tier.estimatedCoins.toLocaleString()} Coins
                      </span>
                    </div>
                  ))}
                </div>

                <p className="flex items-start gap-2 rounded-xl border border-amber-400/35 bg-[#241A0B] p-3 text-[11px] leading-relaxed text-amber-100">
                  <ShieldAlert
                    className="w-4 h-4 text-amber-300 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <span>{DEMO_ENTRY_DISCLAIMER}</span>
                </p>
              </div>
            )}
          </section>
        </div>
      )}

      {/* TAB 4: Final Results & Champion Showcase */}
      {activeTab === 'RESULTS' && tournament.result && (
        <section
          data-testid="tournament-final-results"
          className="space-y-4"
        >
          {/* Champion Spotlight */}
          {tournament.result.champion && (
            <div className="trc-panel-strong rounded-3xl border-2 border-[#F5B731]/70 p-6 text-center">
              <Crown
                className="mx-auto w-10 h-10 text-[#F5B731]"
                aria-hidden="true"
              />
              <div className="mt-2 text-xs font-extrabold uppercase tracking-[0.22em] text-[#F5B731]">
                Official Tournament Champion
              </div>
              <img
                src={ARA_AVATAR_MAP[tournament.result.champion.avatarId]?.src}
                alt={tournament.result.champion.displayName}
                className="mx-auto mt-4 h-24 w-24 rounded-full object-cover border-4 border-[#F5B731]"
              />
              <h2 className="trc-display mt-3 text-2xl sm:text-3xl font-extrabold text-white">
                {tournament.result.champion.displayName}
              </h2>
              <p className="mt-1 text-sm text-slate-300">
                {tournament.result.totalRoundsPlayed} rounds ·{' '}
                {tournament.result.totalMatchesPlayed} matches played ·
                Cumulative Score{' '}
                <strong className="trc-mono text-emerald-300">
                  {tournament.result.champion.cumulativeScore} pts
                </strong>
              </p>
            </div>
          )}

          {/* Standings Table */}
          <div className="trc-panel rounded-2xl p-4 sm:p-5">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
              <h3 className="trc-display text-base font-extrabold text-white flex items-center gap-2">
                <Trophy className="w-4 h-4 text-[#F5B731]" aria-hidden="true" />
                Final Standings ({tournament.result.standings.length}{' '}
                Competitors)
              </h3>
              {tournament.settings.entryType === 'COIN_ENTRY' && (
                <span className="text-[11px] font-bold text-amber-300">
                  Simulated Demo Payouts
                </span>
              )}
            </div>

            <div className="mt-3 space-y-1.5 max-h-[420px] overflow-y-auto pr-1">
              {tournament.result.standings.map((row) => (
                <div
                  key={row.contestantId}
                  className="flex items-center justify-between gap-3 rounded-xl bg-[#08102A] px-3.5 py-2.5 text-xs"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span className="trc-mono w-7 text-center font-extrabold text-[#F5B731]">
                      #{row.rank}
                    </span>
                    <img
                      src={ARA_AVATAR_MAP[row.avatarId]?.src}
                      alt=""
                      className="h-7 w-7 rounded-full object-cover border border-white/15 shrink-0"
                    />
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">
                        {row.displayName}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {row.statusLabel} · {row.matchesWon}/{row.matchesPlayed}{' '}
                        heats won
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4 shrink-0">
                    <span
                      className={`trc-mono font-extrabold ${
                        row.cumulativeScore < 0
                          ? 'text-[#F97360]'
                          : 'text-emerald-300'
                      }`}
                    >
                      {row.cumulativeScore >= 0
                        ? `${row.cumulativeScore} pts`
                        : `${formatSignedPoints(row.cumulativeScore)} pts`}
                    </span>
                    {row.estimatedPrizeCoins > 0 && (
                      <span className="trc-mono font-extrabold text-[#FDE68A]">
                        +{row.estimatedPrizeCoins.toLocaleString()} Coins (DEMO)
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
