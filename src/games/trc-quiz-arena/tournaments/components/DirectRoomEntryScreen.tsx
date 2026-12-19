import React, { useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  KeyRound,
  Lock,
  ShieldCheck,
  Swords,
  Trophy,
  UserPlus,
  Users,
  XCircle,
} from 'lucide-react';
import { CATEGORY_LABEL_MAP, DIFFICULTY_META } from '../../data/categories';
import { TrcBrandLockup } from '../../components/TrcBrandLockup';
import type { RoomCodeVerificationResult, Tournament } from '../types';

interface DirectRoomEntryScreenProps {
  tournament: Tournament;
  viewerUserId: string;
  viewerDisplayName: string;
  spectateToken?: string;
  isBusy: boolean;
  onJoinAsContestant: (roomCode?: string) => Promise<{
    success: boolean;
    error?: string;
    verification?: RoomCodeVerificationResult;
  }>;
  onWatchAsSpectator: () => Promise<{ allowed: boolean; reason?: string }>;
  onEnterRegisteredSeat: () => void;
  onBackToHub: () => void;
}

const MATCH_FORMAT_LABEL: Record<number, string> = {
  2: '1v1 Knockout',
  3: '3-Player Heats',
  4: '4-Player Heats',
  6: '6-Player Heats',
};

export const DirectRoomEntryScreen: React.FC<DirectRoomEntryScreenProps> = ({
  tournament,
  viewerUserId,
  viewerDisplayName,
  spectateToken,
  isBusy,
  onJoinAsContestant,
  onWatchAsSpectator,
  onEnterRegisteredSeat,
  onBackToHub,
}) => {
  const [codeDraft, setCodeDraft] = useState('');
  const [joinError, setJoinError] = useState<string | null>(null);
  const [spectateError, setSpectateError] = useState<string | null>(null);
  const [submittingJoin, setSubmittingJoin] = useState(false);
  const [submittingWatch, setSubmittingWatch] = useState(false);

  const isAlreadyRegistered = tournament.contestants.some((c) => c.id === viewerUserId);
  const isOrganizer = tournament.organizerId === viewerUserId;
  const remainingSeats = Math.max(
    0,
    tournament.settings.maxCapacity - tournament.contestants.length
  );
  const isFull = remainingSeats <= 0;
  const isLocked = tournament.settings.isRoomLocked && !isOrganizer && !isAlreadyRegistered;
  const isPrivate = tournament.settings.visibility === 'PRIVATE';

  const canRegisterNewContestant =
    !isAlreadyRegistered && tournament.status === 'UPCOMING' && !isFull;

  const canWatchSpectator =
    tournament.settings.allowSpectators && tournament.status !== 'CANCELLED';

  const catMeta = CATEGORY_LABEL_MAP[tournament.settings.category];
  const diffMeta = DIFFICULTY_META[tournament.settings.difficulty];

  const handleContestantSubmit = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (isAlreadyRegistered) {
      onEnterRegisteredSeat();
      return;
    }
    if (!canRegisterNewContestant) return;
    setJoinError(null);
    setSubmittingJoin(true);
    try {
      const res = await onJoinAsContestant(isLocked ? codeDraft.trim() : undefined);
      if (!res.success) {
        setJoinError(res.error ?? 'Unable to join as contestant.');
      }
    } finally {
      setSubmittingJoin(false);
    }
  };

  const handleWatchClick = async () => {
    setSpectateError(null);
    setSubmittingWatch(true);
    try {
      const res = await onWatchAsSpectator();
      if (!res.allowed) {
        setSpectateError(res.reason ?? 'Spectator access is not available for this room.');
      }
    } finally {
      setSubmittingWatch(false);
    }
  };

  return (
    <div
      data-testid="direct-room-entry-screen"
      className="mx-auto w-full max-w-4xl space-y-5 pb-10 trc-panel-enter"
    >
      {/* Top Bar */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          data-testid="direct-entry-back-btn"
          onClick={onBackToHub}
          className="trc-btn-ghost inline-flex items-center gap-1.5 min-h-[40px] rounded-xl px-3.5 text-xs sm:text-sm font-semibold text-slate-200 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4 text-sky-300" aria-hidden="true" />
          <span>Tournament Hub</span>
        </button>
        <TrcBrandLockup compact />
      </header>

      {/* Room Identity Hero Card */}
      <section className="trc-panel-strong rounded-3xl border border-sky-400/45 p-5 sm:p-6">
        <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold uppercase tracking-wider">
          <span className="inline-flex items-center gap-1.5 text-[#F5B731]">
            <Swords className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Direct Tournament Room Invitation</span>
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span
            data-testid="direct-entry-status"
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
            {tournament.status === 'UPCOMING'
              ? 'Waiting Room Open'
              : tournament.status.replace('_', ' ')}
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="text-slate-300">
            {isPrivate ? 'Private Room' : 'Public Room'} /{' '}
            {tournament.settings.isRoomLocked ? 'Locked Entry' : 'Open Entry'}
          </span>
        </div>

        <h1 className="trc-display mt-2 text-2xl sm:text-3xl font-extrabold text-white">
          {tournament.settings.title}
        </h1>
        <p className="mt-1 text-sm text-slate-300">{tournament.settings.description}</p>

        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
          <div className="rounded-xl border border-white/10 bg-[#080F26] p-3">
            <div className="text-slate-400">Game Mode</div>
            <div className="mt-0.5 font-bold text-white">
              {tournament.settings.competitiveMode === 'SPEED_CHALLENGE'
                ? 'Speed Challenge'
                : tournament.settings.competitiveMode === 'ELADA_LADDER'
                  ? 'Elada Ladder'
                  : 'Risk & Reward'}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#080F26] p-3">
            <div className="text-slate-400">Match Format</div>
            <div className="mt-0.5 font-bold text-white">
              {MATCH_FORMAT_LABEL[tournament.settings.matchFormat]}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#080F26] p-3">
            <div className="text-slate-400">Seats Filled</div>
            <div className="trc-mono mt-0.5 font-bold text-sky-200">
              {tournament.contestants.length}/{tournament.settings.maxCapacity}{' '}
              {isFull ? '(Full)' : `(${remainingSeats} open)`}
            </div>
          </div>
          <div className="rounded-xl border border-white/10 bg-[#080F26] p-3">
            <div className="text-slate-400">Topic &amp; Level</div>
            <div className="mt-0.5 font-bold text-white truncate">
              {catMeta?.shortLabel ?? tournament.settings.category} · {diffMeta.label}
            </div>
          </div>
        </div>

        <div className="mt-3 text-xs text-slate-400">
          Hosted by <strong className="text-white">{tournament.organizerName}</strong> · Entering as TRC Account:{' '}
          <strong className="text-emerald-300">{viewerDisplayName}</strong>
        </div>
      </section>

      {/* Cancelled / Completed Room Banners */}
      {tournament.status === 'CANCELLED' && (
        <div
          data-testid="direct-entry-cancelled-banner"
          role="alert"
          className="rounded-2xl border-2 border-[#F97360] bg-[#32121B]/95 p-4 flex items-center gap-3 text-sm font-semibold text-[#FCA5A5]"
        >
          <XCircle className="w-6 h-6 shrink-0" aria-hidden="true" />
          <span>
            This tournament room was cancelled by the organizer before launch. Entry and spectating are closed.
          </span>
        </div>
      )}

      {/* Dual Role Selection Cards: JOIN AS CONTESTANT vs WATCH AS SPECTATOR */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* ROLE 1: JOIN AS CONTESTANT */}
        <section
          data-testid="role-card-contestant"
          className="trc-panel-strong rounded-2xl border-2 border-[#F5B731]/60 p-5 flex flex-col justify-between gap-4"
        >
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#F5B731]">
              {isLocked ? (
                <KeyRound className="w-4 h-4" aria-hidden="true" />
              ) : (
                <UserPlus className="w-4 h-4" aria-hidden="true" />
              )}
              <span>Compete on Stage</span>
            </div>
            <h2 className="trc-display mt-1 text-xl font-extrabold text-white">
              {isAlreadyRegistered
                ? 'Resume Contestant Seat'
                : tournament.status === 'COMPLETED'
                  ? 'Contestant Entry Closed'
                  : 'JOIN AS CONTESTANT'}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-300 leading-relaxed">
              {isAlreadyRegistered
                ? `You are already registered as ${viewerDisplayName}. Enter the room lobby without duplicating your seat.`
                : tournament.status === 'CANCELLED'
                  ? 'This tournament was cancelled.'
                  : tournament.status === 'COMPLETED'
                    ? `Tournament finished. Champion: ${tournament.result?.champion?.displayName ?? 'Crowned'}.`
                    : tournament.status === 'LIVE'
                      ? 'Matches are already underway. New contestant registrations are closed, but you can still watch live.'
                      : tournament.status === 'REGISTRATION_PAUSED'
                        ? 'Registration is temporarily paused by the organizer.'
                        : isFull
                          ? `All ${tournament.settings.maxCapacity} contestant seats are filled. You can still watch as a spectator.`
                          : isLocked
                            ? 'This room is locked. Enter the organizer’s 6-digit access code to claim your contestant seat.'
                            : 'Open contestant entry. Claim a podium seat in the bracket under your TRC account name.'}
            </p>

            {/* Inline 6-Digit Access Code Input for Locked Rooms */}
            {canRegisterNewContestant && isLocked && (
              <form onSubmit={(e) => void handleContestantSubmit(e)} className="mt-4 space-y-2">
                <label
                  htmlFor="direct-entry-room-code"
                  className="block text-[11px] font-bold uppercase tracking-wider text-amber-200"
                >
                  6-Digit Contestant Access Code
                </label>
                <input
                  id="direct-entry-room-code"
                  data-testid="direct-entry-code-input"
                  type="text"
                  inputMode="numeric"
                  maxLength={6}
                  value={codeDraft}
                  onChange={(e) => {
                    setCodeDraft(e.target.value.replace(/\D/g, '').slice(0, 6));
                    if (joinError) setJoinError(null);
                  }}
                  placeholder="000000"
                  className="trc-mono min-h-[46px] w-full rounded-xl border border-amber-400/60 bg-[#080F26] px-4 text-center text-lg font-extrabold tracking-[0.28em] text-[#FDE68A] focus:border-[#F5B731] focus:outline-none"
                />
              </form>
            )}

            {joinError && (
              <div
                data-testid="direct-entry-join-error"
                role="alert"
                className="mt-3 rounded-xl border border-[#F97360]/70 bg-[#32121B] px-3 py-2 text-xs font-semibold text-[#FCA5A5] flex items-center gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{joinError}</span>
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="direct-join-contestant-btn"
            disabled={isBusy || submittingJoin || (!isAlreadyRegistered && !canRegisterNewContestant)}
            onClick={() => void handleContestantSubmit()}
            className="trc-btn-gold inline-flex items-center justify-center gap-2 min-h-[48px] w-full rounded-xl px-5 text-sm font-extrabold cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
          >
            {isAlreadyRegistered ? (
              <>
                <CheckCircle2 className="w-4 h-4" aria-hidden="true" />
                <span>Enter My Contestant Lobby</span>
              </>
            ) : isLocked ? (
              <>
                <Lock className="w-4 h-4" aria-hidden="true" />
                <span>{submittingJoin ? 'Verifying Code…' : 'JOIN AS CONTESTANT'}</span>
              </>
            ) : (
              <>
                <Users className="w-4 h-4" aria-hidden="true" />
                <span>{submittingJoin ? 'Registering…' : 'JOIN AS CONTESTANT'}</span>
              </>
            )}
          </button>
        </section>

        {/* ROLE 2: WATCH AS SPECTATOR */}
        <section
          data-testid="role-card-spectator"
          className="trc-panel-strong rounded-2xl border-2 border-sky-400/60 p-5 flex flex-col justify-between gap-4"
        >
          <div>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.18em] text-sky-300">
              <Eye className="w-4 h-4" aria-hidden="true" />
              <span>View-Only Studio Broadcast</span>
            </div>
            <h2 className="trc-display mt-1 text-xl font-extrabold text-white">
              {tournament.status === 'COMPLETED'
                ? 'VIEW FINAL RESULTS & BRACKET'
                : 'WATCH AS SPECTATOR'}
            </h2>
            <p className="mt-1 text-xs sm:text-sm text-slate-300 leading-relaxed">
              {!tournament.settings.allowSpectators
                ? 'Spectator viewing has been disabled by the organizer for this room.'
                : tournament.status === 'CANCELLED'
                  ? 'Spectating is unavailable because this tournament was cancelled.'
                  : isPrivate && !spectateToken && !isOrganizer && !isAlreadyRegistered
                    ? 'This is a private room. Open the organizer’s signed spectator link to watch live in read-only mode.'
                    : tournament.settings.isRoomLocked
                      ? 'Watch the live bracket, podium scores, and studio heats in view-only mode — no 6-digit contestant code required!'
                      : 'Follow the elimination bracket, live podium scores, and studio matches in read-only spectator mode.'}
            </p>

            <div className="mt-3 rounded-xl border border-sky-400/30 bg-[#0A183B]/80 p-3 text-xs text-sky-100 flex items-center gap-2">
              {tournament.status === 'COMPLETED' ? (
                <Trophy className="w-4 h-4 text-[#F5B731] shrink-0" aria-hidden="true" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-sky-300 shrink-0" aria-hidden="true" />
              )}
              <span>
                {tournament.status === 'COMPLETED'
                  ? 'Inspect final podium standings and bracket match history.'
                  : 'Spectators see live questions and scoreboards with contestant controls disabled.'}
              </span>
            </div>

            {spectateError && (
              <div
                data-testid="direct-entry-spectate-error"
                role="alert"
                className="mt-3 rounded-xl border border-[#F97360]/70 bg-[#32121B] px-3 py-2 text-xs font-semibold text-[#FCA5A5] flex items-center gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{spectateError}</span>
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="direct-watch-spectator-btn"
            disabled={isBusy || submittingWatch || !canWatchSpectator}
            onClick={() => void handleWatchClick()}
            className="inline-flex items-center justify-center gap-2 min-h-[48px] w-full rounded-xl border-2 border-sky-400 bg-[#0E2457] hover:bg-[#15347A] px-5 text-sm font-extrabold text-white cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
          >
            <Eye className="w-4 h-4 text-sky-300" aria-hidden="true" />
            <span>
              {submittingWatch
                ? 'Opening Broadcast…'
                : tournament.status === 'COMPLETED'
                  ? 'VIEW FINAL RESULTS'
                  : 'WATCH AS SPECTATOR'}
            </span>
          </button>
        </section>
      </div>
    </div>
  );
};
