import React, { useState } from 'react';
import {
  Check,
  Copy,
  Eye,
  Globe,
  KeyRound,
  Link2,
  Lock,
  Share2,
  ShieldCheck,
} from 'lucide-react';
import type { Tournament } from '../types';
import {
  buildCanonicalTournamentUrl,
  copyTextToClipboard,
  generateRoomSpectatorToken,
  triggerNativeShare,
} from '../roomLinks';

interface TournamentRoomSharePanelProps {
  tournament: Tournament;
  isOrganizer: boolean;
}

export const TournamentRoomSharePanel: React.FC<TournamentRoomSharePanelProps> = ({
  tournament,
  isOrganizer,
}) => {
  const [copiedKey, setCopiedKey] = useState<'room' | 'spectator' | 'code' | null>(null);
  const [shareNote, setShareNote] = useState<string | null>(null);

  const arenaName = tournament.settings.category === 'english-language' ? 'IELTS Prep Quiz' : 'TRC Quiz Arena';
  const canonicalUrl = buildCanonicalTournamentUrl(tournament.inviteSlug);
  const spectatorToken =
    tournament.spectatorToken ??
    generateRoomSpectatorToken(tournament.id, tournament.inviteSlug);
  const privateSpectatorUrl = buildCanonicalTournamentUrl(tournament.inviteSlug, {
    spectateToken: spectatorToken,
  });

  const handleCopy = async (key: 'room' | 'spectator' | 'code', value: string) => {
    const ok = await copyTextToClipboard(value);
    setCopiedKey(key);
    setShareNote(
      ok
        ? key === 'code'
          ? '6-digit contestant access code copied. Share separately from the room link.'
          : key === 'spectator'
            ? 'Signed spectator watch link copied!'
            : 'Tournament room link copied to clipboard!'
        : 'Select the link box below to copy manually.'
    );
    window.setTimeout(() => setCopiedKey(null), 2200);
  };

  const handleNativeShare = async () => {
    const shared = await triggerNativeShare({
      title: `${tournament.settings.title} — ${arenaName}`,
      text: `Join or watch "${tournament.settings.title}" on ${arenaName}!`,
      url: canonicalUrl,
    });
    if (!shared) {
      await handleCopy('room', canonicalUrl);
    }
  };

  const accessSummary = `${tournament.settings.visibility === 'PUBLIC' ? 'Public' : 'Private'} · ${
    tournament.settings.isRoomLocked ? 'Locked Contestant Entry' : 'Open Contestant Entry'
  }`;

  return (
    <section
      data-testid="tournament-room-share-panel"
      aria-label="Share tournament room"
      className="trc-panel rounded-2xl border border-sky-400/40 p-4 sm:p-5 space-y-3.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.18em] text-sky-300">
            <Link2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Shareable Room Link</span>
          </div>
          <h3 className="trc-display mt-0.5 text-base font-extrabold text-white">
            {tournament.settings.title}
          </h3>
        </div>

        <span className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0A1332] px-2.5 py-1 text-[11px] font-bold text-slate-200">
          {tournament.settings.isRoomLocked ? (
            <Lock className="w-3.5 h-3.5 text-amber-300" aria-hidden="true" />
          ) : (
            <Globe className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
          )}
          <span>{accessSummary}</span>
        </span>
      </div>

      {/* Canonical Room URL + Copy / Share Controls (Manual Fallback Input Always Visible) */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
        <label htmlFor={`share-url-${tournament.id}`} className="sr-only">
          Canonical Tournament Room URL
        </label>
        <input
          id={`share-url-${tournament.id}`}
          data-testid="canonical-room-url-input"
          type="text"
          readOnly
          value={canonicalUrl}
          onFocus={(e) => e.currentTarget.select()}
          className="trc-mono flex-1 min-h-[42px] rounded-xl border border-slate-700 bg-[#070D24] px-3 text-xs text-sky-200 focus:border-sky-400 focus:outline-none"
        />

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            data-testid="copy-room-link-btn"
            onClick={() => void handleCopy('room', canonicalUrl)}
            className="trc-btn-gold inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-xl px-4 text-xs font-extrabold whitespace-nowrap cursor-pointer"
          >
            {copiedKey === 'room' ? (
              <>
                <Check className="w-4 h-4" aria-hidden="true" />
                <span>Copied!</span>
              </>
            ) : (
              <>
                <Copy className="w-4 h-4" aria-hidden="true" />
                <span>COPY ROOM LINK</span>
              </>
            )}
          </button>

          <button
            type="button"
            data-testid="native-share-room-btn"
            onClick={() => void handleNativeShare()}
            className="trc-btn-ghost inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-xl px-3 text-xs font-bold text-slate-200 cursor-pointer"
            aria-label="Share room link"
          >
            <Share2 className="w-4 h-4 text-sky-300" aria-hidden="true" />
            <span className="hidden sm:inline">Share</span>
          </button>
        </div>
      </div>

      <p className="text-[11px] text-slate-300 flex items-center gap-1.5">
        <ShieldCheck className="w-3.5 h-3.5 text-emerald-300 shrink-0" aria-hidden="true" />
        <span>
          Anyone opening this link can choose <strong>Join as Contestant</strong> or{' '}
          <strong>Watch as Spectator</strong>. 6-digit room codes are never placed inside URLs.
        </span>
      </p>

      {/* Organizer-Only Private Access Code & Signed Private Spectator Link */}
      {isOrganizer && (tournament.settings.isRoomLocked || tournament.settings.visibility === 'PRIVATE') && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-white/10">
          {tournament.settings.isRoomLocked && tournament.settings.roomCode && (
            <div className="rounded-xl border border-amber-400/45 bg-[#1F170B] p-3 flex items-center justify-between gap-2">
              <div>
                <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                  <KeyRound className="w-3 h-3" aria-hidden="true" />
                  <span>Private 6-Digit Contestant Code</span>
                </div>
                <div
                  data-testid="share-panel-room-code"
                  className="trc-mono mt-0.5 text-lg font-extrabold tracking-[0.22em] text-[#FDE68A]"
                >
                  {tournament.settings.roomCode}
                </div>
                <div className="text-[10px] text-amber-200/80">
                  Send privately to invited contestants only
                </div>
              </div>
              <button
                type="button"
                data-testid="copy-private-code-btn"
                onClick={() => void handleCopy('code', tournament.settings.roomCode ?? '')}
                className="rounded-lg border border-amber-400/50 bg-[#0C1536] hover:bg-[#162354] px-3 py-2 text-xs font-bold text-[#FDE68A] cursor-pointer whitespace-nowrap"
              >
                {copiedKey === 'code' ? 'Copied' : 'Copy Code'}
              </button>
            </div>
          )}

          {tournament.settings.visibility === 'PRIVATE' && tournament.settings.allowSpectators && (
            <div className="rounded-xl border border-sky-400/45 bg-[#0A183B] p-3 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-sky-300">
                  <Eye className="w-3 h-3" aria-hidden="true" />
                  <span>Signed Private Spectator Link</span>
                </div>
                <div className="trc-mono mt-1 text-[11px] text-sky-100 truncate">
                  {privateSpectatorUrl}
                </div>
                <div className="text-[10px] text-slate-400">
                  Room-scoped view-only watch token
                </div>
              </div>
              <button
                type="button"
                data-testid="copy-spectator-link-btn"
                onClick={() => void handleCopy('spectator', privateSpectatorUrl)}
                className="rounded-lg border border-sky-400/50 bg-[#0D2152] hover:bg-[#143072] px-3 py-2 text-xs font-bold text-sky-100 cursor-pointer whitespace-nowrap shrink-0"
              >
                {copiedKey === 'spectator' ? 'Copied' : 'Copy Watch Link'}
              </button>
            </div>
          )}
        </div>
      )}

      {shareNote && (
        <div
          role="status"
          data-testid="share-feedback-toast"
          className="rounded-lg border border-emerald-400/45 bg-emerald-950/60 px-3 py-1.5 text-xs font-semibold text-emerald-200"
        >
          {shareNote}
        </div>
      )}
    </section>
  );
};
