import React from 'react';
import { Trophy } from 'lucide-react';
import type { EladaContestantState } from '../../modes/elada-ladder/EladaLadderTypes';
import { STUDIO_NAMEPLATE_MAP } from '../../engine/cosmetics';
import { ContestantAvatar } from '../ContestantPodiums';

interface TrcBriefcaseHeroProps {
  highestRung: number;
  maxRungs: number;
  winner: EladaContestantState | null;
  winningStage: 2 | 3 | null;
  currentStage: 1 | 2 | 3;
}

/**
 * Renders the SINGLE suspended TRC Championship Briefcase at the top center
 * of the entire Elada Match stage. Never duplicated per contestant.
 */
export const TrcBriefcaseHero: React.FC<TrcBriefcaseHeroProps> = ({
  highestRung,
  maxRungs,
  winner,
  winningStage,
  currentStage,
}) => {
  const rungsLeftForLeader = Math.max(0, maxRungs - highestRung);
  const isWithinReach = !winner && rungsLeftForLeader <= 2 && highestRung > 0;
  const winnerPlate = winner
    ? STUDIO_NAMEPLATE_MAP[winner.studioNameplateId] ?? STUDIO_NAMEPLATE_MAP['studio-standard']
    : null;

  return (
    <div
      data-testid="single-trc-briefcase"
      className={`relative overflow-hidden rounded-2xl border-2 px-4 py-3.5 sm:px-6 sm:py-4 transition-all ${
        winner
          ? 'border-[#F5B731] bg-gradient-to-b from-[#3A2809]/95 via-[#1C160B]/95 to-[#0A132F]/95 shadow-[0_0_48px_rgba(245,183,49,0.45)]'
          : isWithinReach
            ? 'border-[#F5B731]/90 bg-gradient-to-b from-[#2A200B]/95 via-[#13193A]/95 to-[#0A122C]/95 shadow-[0_0_32px_rgba(245,183,49,0.28)]'
            : 'border-[#F5B731]/55 bg-gradient-to-b from-[#171E45]/95 via-[#0E1638]/95 to-[#08102A]/95'
      }`}
    >
      {/* Overhead Studio Suspension Cables & Spotlight Cone */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 flex justify-center"
      >
        <div className="flex items-start gap-20">
          <div className="h-6 w-[2px] bg-gradient-to-b from-slate-300/70 to-[#F5B731]/80" />
          <div className="h-6 w-[2px] bg-gradient-to-b from-slate-300/70 to-[#F5B731]/80" />
        </div>
      </div>

      <div className="relative z-10 flex flex-col sm:flex-row items-center justify-center gap-4 text-center sm:text-left">
        {/* Iconic TRC Briefcase SVG Emblem (Single Centerpiece) */}
        <div
          className={`relative shrink-0 transition-transform duration-500 ${
            winner ? 'scale-110' : isWithinReach ? 'scale-105' : ''
          }`}
        >
          <svg
            width="118"
            height="82"
            viewBox="0 0 140 98"
            fill="none"
            role="img"
            aria-label="TRC Championship Briefcase suspended at Rung 12"
            className="drop-shadow-[0_10px_24px_rgba(245,183,49,0.42)]"
          >
            <defs>
              <linearGradient id="trcCaseBody" x1="12" y1="20" x2="128" y2="92" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#FDE68A" />
                <stop offset="35%" stopColor="#F5B731" />
                <stop offset="72%" stopColor="#B45309" />
                <stop offset="100%" stopColor="#78350F" />
              </linearGradient>
              <linearGradient id="trcCaseFace" x1="18" y1="28" x2="122" y2="86" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#1B2856" />
                <stop offset="50%" stopColor="#0C1432" />
                <stop offset="100%" stopColor="#162148" />
              </linearGradient>
            </defs>

            {/* Top Grip Handle */}
            <path
              d="M48 22V14C48 9.5 51.5 6 56 6H84C88.5 6 92 9.5 92 14V22"
              stroke="#FDE68A"
              strokeWidth="5"
              strokeLinecap="round"
            />
            <rect x="44" y="18" width="10" height="6" rx="2" fill="#B45309" />
            <rect x="86" y="18" width="10" height="6" rx="2" fill="#B45309" />

            {/* Metallic Gold Outer Shell */}
            <rect
              x="10"
              y="22"
              width="120"
              height="70"
              rx="10"
              fill="url(#trcCaseBody)"
              stroke="#FEF08A"
              strokeWidth="2"
            />

            {/* Obsidian Armored Faceplate */}
            <rect
              x="17"
              y="30"
              width="106"
              height="54"
              rx="6"
              fill="url(#trcCaseFace)"
              stroke="#F5B731"
              strokeWidth="1.5"
            />

            {/* Twin Championship Latches */}
            <rect x="34" y="23" width="12" height="10" rx="2" fill="#FEF08A" stroke="#78350F" strokeWidth="1" />
            <rect x="94" y="23" width="12" height="10" rx="2" fill="#FEF08A" stroke="#78350F" strokeWidth="1" />

            {/* Diagonal Studio Ribs */}
            <path d="M22 40H118" stroke="#F5B731" strokeOpacity="0.28" strokeWidth="1.2" />
            <path d="M22 74H118" stroke="#F5B731" strokeOpacity="0.28" strokeWidth="1.2" />

            {/* Center TRC Crest Plaque */}
            <rect
              x="44"
              y="43"
              width="52"
              height="28"
              rx="5"
              fill="#F5B731"
              stroke="#FEF9C3"
              strokeWidth="1.5"
            />
            <text
              x="70"
              y="62"
              textAnchor="middle"
              fill="#070B1A"
              fontSize="16"
              fontWeight="900"
              letterSpacing="1.5"
              fontFamily="system-ui, -apple-system, sans-serif"
            >
              TRC
            </text>
          </svg>
        </div>

        {/* Centerpiece Status Readout */}
        <div className="min-w-0">
          {winner && winnerPlate ? (
            <>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.2em] text-[#FDE68A]">
                <Trophy className="w-4 h-4 text-[#F5B731]" aria-hidden="true" />
                <span>
                  TRC BRIEFCASE CLAIMED · STAGE {winningStage} CHAMPION
                </span>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-center sm:justify-start gap-3">
                <ContestantAvatar
                  avatarId={winner.avatarId}
                  accentHex={winner.accentHex}
                  outfitId={winner.studioOutfitId}
                  size={44}
                  label={winner.displayName}
                />
                <div className={`rounded-lg border px-3 py-1.5 ${winnerPlate.bannerClass}`}>
                  <span className={`trc-display text-base sm:text-lg font-black ${winnerPlate.textClass}`}>
                    {winner.displayName}
                  </span>
                </div>
                <span className="trc-mono text-sm font-black text-[#F5B731]">
                  RUNG {maxRungs}/{maxRungs}
                </span>
              </div>
            </>
          ) : (
            <>
              <div className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-[#F5B731]">
                Suspended Above All Ladders · Goal: Rung {maxRungs}
              </div>
              <h2 className="trc-display mt-0.5 text-lg sm:text-xl font-black text-white">
                {isWithinReach
                  ? 'THE TRC BRIEFCASE IS WITHIN REACH!'
                  : 'TRC CHAMPIONSHIP BRIEFCASE'}
              </h2>
              <p className="mt-0.5 text-xs sm:text-sm text-slate-200">
                {highestRung === 0
                  ? `Stage ${currentStage} · First contestant to climb all ${maxRungs} rungs grabs the single TRC Briefcase and wins immediately.`
                  : `Stage ${currentStage} · Leader is at Rung ${highestRung}/${maxRungs} (${rungsLeftForLeader} ${rungsLeftForLeader === 1 ? 'rung' : 'rungs'} to the briefcase).`}
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
