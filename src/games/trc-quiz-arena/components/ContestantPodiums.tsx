import React, { useState } from 'react';
import { ARA_AVATAR_ASSETS } from '../config/scoringConfig';
import { STUDIO_NAMEPLATE_MAP, STUDIO_OUTFIT_MAP } from '../engine/cosmetics';
import { formatScoreValue, formatSignedPoints } from '../engine/scoring';
import type { Contestant, StudioOutfitId } from '../types';

const FallbackSvgAvatar: React.FC<{
  avatarId: Contestant['avatarId'];
  accentHex: string;
  size: number;
}> = ({ avatarId, accentHex, size }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
    className="shrink-0"
  >
    <circle cx="32" cy="32" r="30" fill="#0B1330" stroke={accentHex} strokeWidth="2.5" />
    <circle cx="32" cy="32" r="26" fill={accentHex} fillOpacity="0.14" />

    {avatarId === 'player' && (
      <>
        <path d="M13 58 C15 44, 22 40, 32 40 C42 40, 49 44, 51 58 Z" fill="#1D4ED8" />
        <path d="M26 40 L32 49 L38 40 Z" fill="#FDE68A" />
        <circle cx="32" cy="26" r="11" fill="#8E5838" />
        <path d="M21 24 C21 15, 26 12, 32 12 C38 12, 43 15, 43 24 C40 19, 24 19, 21 24 Z" fill="#12141D" />
        <circle cx="28" cy="26" r="1.6" fill="#12141D" />
        <circle cx="36" cy="26" r="1.6" fill="#12141D" />
        <path d="M28 31 Q32 34.5 36 31" stroke="#1E120B" strokeWidth="1.8" strokeLinecap="round" />
      </>
    )}

    {avatarId === 'adaeze' && (
      <>
        <path d="M13 58 C15 44, 22 40, 32 40 C42 40, 49 44, 51 58 Z" fill="#92400E" />
        <path d="M25 41 Q32 46 39 41" stroke="#F5B731" strokeWidth="2.4" strokeLinecap="round" />
        <ellipse cx="32" cy="18" rx="14" ry="8" fill="#B45309" stroke="#FDE68A" strokeWidth="1.2" />
        <circle cx="32" cy="27" r="10.5" fill="#7D492C" />
        <circle cx="28" cy="27" r="1.6" fill="#12141D" />
        <circle cx="36" cy="27" r="1.6" fill="#12141D" />
        <path d="M28.5 32 Q32 35 35.5 32" stroke="#1E120B" strokeWidth="1.7" strokeLinecap="round" />
      </>
    )}

    {avatarId === 'tunde' && (
      <>
        <path d="M13 58 C15 44, 22 40, 32 40 C42 40, 49 44, 51 58 Z" fill="#5B21B6" />
        <path d="M24 40 L32 47 L40 40" stroke="#C084FC" strokeWidth="2" />
        <circle cx="32" cy="26" r="11" fill="#6F4026" />
        <path d="M21 22 C22 14, 26 11, 32 11 C38 11, 42 14, 43 22 Z" fill="#14141D" />
        <rect x="24" y="23" width="6.5" height="4.5" rx="1.5" stroke="#E9D5FF" strokeWidth="1.3" />
        <rect x="33.5" y="23" width="6.5" height="4.5" rx="1.5" stroke="#E9D5FF" strokeWidth="1.3" />
        <line x1="30.5" y1="25" x2="33.5" y2="25" stroke="#E9D5FF" strokeWidth="1.3" />
        <path d="M28 31.5 Q32 34 36 31.5" stroke="#1E120B" strokeWidth="1.7" strokeLinecap="round" />
      </>
    )}

    {avatarId === 'zuri' && (
      <>
        <path d="M13 58 C15 44, 22 40, 32 40 C42 40, 49 44, 51 58 Z" fill="#9A3412" />
        <circle cx="22" cy="18" r="6" fill="#18151F" />
        <circle cx="42" cy="18" r="6" fill="#18151F" />
        <circle cx="32" cy="15" r="7" fill="#18151F" />
        <circle cx="32" cy="27" r="10.5" fill="#9A6240" />
        <circle cx="28" cy="27" r="1.6" fill="#12141D" />
        <circle cx="36" cy="27" r="1.6" fill="#12141D" />
        <path d="M28.5 32 Q32 35.5 35.5 32" stroke="#1E120B" strokeWidth="1.7" strokeLinecap="round" />
        <circle cx="21" cy="30" r="1.6" fill="#FDE68A" />
        <circle cx="43" cy="30" r="1.6" fill="#FDE68A" />
      </>
    )}

    {avatarId === 'kemi' && (
      <>
        <path d="M13 58 C15 44, 22 40, 32 40 C42 40, 49 44, 51 58 Z" fill="#0F766E" />
        <circle cx="32" cy="14" r="8" fill="#231812" />
        <circle cx="32" cy="27" r="10.5" fill="#814B2C" />
        <rect x="23.5" y="24" width="7" height="4.8" rx="2" stroke="#F5B731" strokeWidth="1.4" />
        <rect x="33.5" y="24" width="7" height="4.8" rx="2" stroke="#F5B731" strokeWidth="1.4" />
        <line x1="30.5" y1="26.2" x2="33.5" y2="26.2" stroke="#F5B731" strokeWidth="1.3" />
        <path d="M28.5 32.5 Q32 35 35.5 32.5" stroke="#1E120B" strokeWidth="1.7" strokeLinecap="round" />
      </>
    )}

    {avatarId === 'emeka' && (
      <>
        <path d="M13 58 C15 44, 22 40, 32 40 C42 40, 49 44, 51 58 Z" fill="#881337" />
        <path d="M25 40 L32 48 L39 40 Z" fill="#1E293B" />
        <circle cx="32" cy="26" r="11" fill="#875234" />
        <path d="M21 22 C22 14, 26 11, 32 11 C38 11, 42 14, 43 22 Z" fill="#14141C" />
        <circle cx="28" cy="26" r="1.6" fill="#12141D" />
        <circle cx="36" cy="26" r="1.6" fill="#12141D" />
        <path d="M28 31.5 Q32 34.5 36 31.5" stroke="#1E120B" strokeWidth="1.8" strokeLinecap="round" />
      </>
    )}
  </svg>
);

export const ContestantAvatar: React.FC<{
  avatarId: Contestant['avatarId'];
  accentHex: string;
  size?: number;
  label?: string;
  outfitId?: StudioOutfitId;
}> = ({ avatarId, accentHex, size = 48, label, outfitId }) => {
  const [imgFailed, setImgFailed] = useState(false);
  const src = ARA_AVATAR_ASSETS[avatarId];
  const outfit = outfitId ? STUDIO_OUTFIT_MAP[outfitId] : undefined;
  const effectiveAccent = outfit?.accentHex ?? accentHex;

  if (imgFailed || !src) {
    return (
      <FallbackSvgAvatar avatarId={avatarId} accentHex={effectiveAccent} size={size} />
    );
  }

  return (
    <div
      style={{
        width: size,
        height: size,
        padding: outfit ? 2.5 : 0,
        background: outfit ? outfit.ringGradient : '#0B1330',
        borderColor: outfit ? 'transparent' : effectiveAccent,
        boxShadow: `0 0 ${outfit ? 18 : 14}px ${effectiveAccent}55`,
      }}
      className={`relative shrink-0 rounded-full ${outfit ? '' : 'border-2'}`}
    >
      <div className="h-full w-full overflow-hidden rounded-full bg-[#0B1330]">
        <img
          src={src}
          alt={label ?? `${avatarId} Ara 3D avatar`}
          referrerPolicy="no-referrer"
          onError={() => setImgFailed(true)}
          className="h-full w-full object-cover scale-[1.07]"
        />
      </div>
      {outfit && size >= 44 && (
        <span
          style={{ backgroundColor: outfit.accentHex }}
          className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 rounded px-1 py-[1px] text-[8px] font-black tracking-wider text-[#06091A] shadow"
        >
          {outfit.collarBadge}
        </span>
      )}
    </div>
  );
};

export function statusLabel(status: Contestant['status']): string {
  switch (status) {
    case 'ready':
      return 'Ready';
    case 'thinking':
      return 'Answering';
    case 'waiting':
      return 'Waiting';
    case 'answering':
      return 'Answering';
    case 'locked':
      return 'Answer Locked';
    case 'skipped':
      return 'Skipped (0)';
    case 'correct':
      return 'Correct';
    case 'incorrect':
      return 'Wrong (−150)';
    case 'timeout':
      return 'No Response (0)';
    case 'champion':
      return 'Champion';
  }
}

export function statusTextClass(status: Contestant['status']): string {
  switch (status) {
    case 'correct':
      return 'text-emerald-300';
    case 'incorrect':
      return 'text-[#F97360]';
    case 'answering':
      return 'text-[#FDE68A]';
    case 'locked':
      return 'text-sky-300';
    case 'skipped':
    case 'timeout':
      return 'text-slate-300';
    case 'champion':
      return 'text-[#FDE68A]';
    default:
      return 'text-slate-300';
  }
}

interface ContestantPodiumsProps {
  contestants: Contestant[];
  mode?: 'stage' | 'compact';
}

export const ContestantPodiums: React.FC<ContestantPodiumsProps> = ({
  contestants,
  mode = 'stage',
}) => {
  const gridColsClass =
    contestants.length === 2
      ? 'grid-cols-2'
      : contestants.length === 3
        ? 'grid-cols-1 sm:grid-cols-3'
        : contestants.length >= 5
          ? 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-3'
          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';

  const compactGridClass =
    contestants.length === 2
      ? 'grid-cols-2'
      : contestants.length === 3
        ? 'grid-cols-3'
        : contestants.length >= 5
          ? 'grid-cols-2 sm:grid-cols-3'
          : 'grid-cols-2 sm:grid-cols-4';

  if (mode === 'compact') {
    const sorted = [...contestants].sort((a, b) => a.rank - b.rank);
    return (
      <div
        aria-label="Contestant standings"
        className={`grid ${compactGridClass} gap-2`}
      >
        {sorted.map((c) => {
          const isNeg = c.score < 0;
          const isAnswering = c.status === 'answering';
          return (
            <div
              key={c.id}
              data-testid={`compact-podium-${c.id}`}
              className={`rounded-xl px-2.5 py-2 border transition-colors ${
                isAnswering
                  ? 'bg-[#2A200C]/95 border-[#F5B731]'
                  : c.isHuman
                    ? 'bg-[#11224D]/95 border-[#38BDF8]/70'
                    : 'bg-[#0C1432]/90 border-slate-700/60'
              }`}
            >
              <div className="flex items-center gap-2 min-w-0">
                <ContestantAvatar
                  avatarId={c.avatarId}
                  accentHex={isAnswering ? '#F5B731' : c.accentHex}
                  size={32}
                  label={c.name}
                  outfitId={c.isHuman ? c.studioOutfitId : undefined}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-semibold text-white truncate">
                      #{c.rank} {c.name.replace(' (AI)', '')}
                    </span>
                    {!c.isHuman && (
                      <span className="text-[10px] text-slate-400 shrink-0">
                        AI
                      </span>
                    )}
                  </div>
                  <div className="flex items-baseline justify-between gap-1 mt-0.5">
                    <span
                      className={`trc-mono text-sm font-bold ${
                        isNeg ? 'text-[#F97360]' : 'text-[#FDE68A]'
                      }`}
                    >
                      {formatScoreValue(c.score)}
                    </span>
                    {c.lastPointsDelta !== 0 ? (
                      <span
                        className={`trc-mono text-[11px] font-bold ${
                          c.lastPointsDelta > 0
                            ? 'text-emerald-300'
                            : 'text-[#F97360]'
                        }`}
                      >
                        {formatSignedPoints(c.lastPointsDelta)}
                      </span>
                    ) : (
                      <span className={`text-[10px] truncate ${statusTextClass(c.status)}`}>
                        {statusLabel(c.status)}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div
      aria-label="Studio contestant podiums"
      className={`grid ${gridColsClass} gap-3`}
    >
      {contestants.map((c) => {
        const isLeader = c.rank === 1 && c.score > 0;
        const isNeg = c.score < 0;
        const humanOutfit = c.isHuman && c.studioOutfitId ? STUDIO_OUTFIT_MAP[c.studioOutfitId] : undefined;
        const humanNameplate =
          c.isHuman && c.studioNameplateId ? STUDIO_NAMEPLATE_MAP[c.studioNameplateId] : undefined;
        const borderClass =
          c.status === 'answering'
            ? 'border-[#F5B731] bg-[#241C0F]/95'
            : c.isHuman
              ? humanOutfit?.podiumTintClass ?? 'border-[#38BDF8]/80 bg-[#0F204A]/95'
              : isLeader
                ? 'border-[#F5B731]/70 bg-[#121B42]/95'
                : 'border-slate-700/60 bg-[#0C1432]/92';

        return (
          <div
            key={c.id}
            data-testid={`stage-podium-${c.id}`}
            className={`relative rounded-2xl border p-3.5 transition-transform duration-200 ${borderClass}`}
          >
            {/* Podium Top LED Strip */}
            <div
              className="h-1 w-full rounded-full mb-3"
              style={{
                backgroundColor:
                  c.status === 'correct'
                    ? '#10B981'
                    : c.status === 'incorrect'
                      ? '#F97360'
                      : c.status === 'answering'
                        ? '#F5B731'
                        : humanOutfit?.accentHex ?? c.accentHex,
              }}
            />

            <div className="flex items-center gap-3">
              <ContestantAvatar
                avatarId={c.avatarId}
                accentHex={c.accentHex}
                size={50}
                label={c.name}
                outfitId={c.isHuman ? c.studioOutfitId : undefined}
              />
              <div className="min-w-0 flex-1">
                {humanNameplate ? (
                  <div
                    className={`rounded-lg border px-2 py-1 ${humanNameplate.bannerClass}`}
                    data-testid="equipped-nameplate"
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span
                        className={`trc-display font-bold text-xs sm:text-sm truncate ${humanNameplate.textClass}`}
                      >
                        {c.name}
                      </span>
                      <span
                        style={{ color: humanNameplate.accentHex }}
                        className="trc-mono text-[10px] font-black tracking-wider shrink-0"
                      >
                        {humanNameplate.emblemText} #{c.rank}
                      </span>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center justify-between gap-2">
                      <span className="trc-display font-bold text-sm text-white truncate">
                        {c.name}
                      </span>
                      <span className="trc-mono text-xs font-bold text-[#F5B731] shrink-0">
                        #{c.rank}
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-400 truncate">
                      {c.isHuman ? 'TRC Account Contestant' : c.subtitle}
                    </div>
                  </>
                )}
              </div>
            </div>

            {/* Podium Score Display */}
            <div className="mt-3 pt-2.5 border-t border-slate-700/50 flex items-end justify-between">
              <div>
                <div className="text-[11px] text-slate-400">Score</div>
                <div className="flex items-baseline gap-2">
                  <span
                    className={`trc-mono text-xl font-bold ${
                      isNeg ? 'text-[#F97360]' : 'text-white'
                    }`}
                  >
                    {formatScoreValue(c.score)}
                  </span>
                  {c.lastPointsDelta !== 0 && (
                    <span
                      className={`trc-mono trc-score-delta text-xs font-bold ${
                        c.lastPointsDelta > 0
                          ? 'text-emerald-300'
                          : 'text-[#F97360]'
                      }`}
                    >
                      {formatSignedPoints(c.lastPointsDelta)}
                    </span>
                  )}
                </div>
              </div>

              <div className="text-right">
                <div className={`text-xs font-semibold ${statusTextClass(c.status)}`}>
                  {statusLabel(c.status)}
                </div>
                {c.streak >= 2 && (
                  <div className="trc-mono text-[11px] text-[#FDE68A]">
                    {c.streak}x streak
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
};
