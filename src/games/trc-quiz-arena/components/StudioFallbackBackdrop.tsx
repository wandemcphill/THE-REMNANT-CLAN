import React from 'react';
import type { AnswerOutcome, GamePhase } from '../types';

interface StudioFallbackBackdropProps {
  phase: GamePhase;
  lastOutcome: AnswerOutcome | null;
  isUrgent: boolean;
  isPlayerChampion: boolean;
}

/**
 * Polished non-WebGL architectural broadcast studio backdrop.
 * Automatically mounts when WebGL is unavailable, fails to initialize,
 * or when `forceFallbackStage` is enabled for low-power embeds.
 */
export const StudioFallbackBackdrop: React.FC<StudioFallbackBackdropProps> = ({
  phase,
  lastOutcome,
  isUrgent,
  isPlayerChampion,
}) => {
  let primaryGlow = 'rgba(56, 189, 248, 0.24)';
  let secondaryGlow = 'rgba(124, 58, 237, 0.24)';
  let ringColor = '#38BDF8';

  if (phase === 'RESULTS' && isPlayerChampion) {
    primaryGlow = 'rgba(245, 183, 49, 0.34)';
    secondaryGlow = 'rgba(56, 189, 248, 0.24)';
    ringColor = '#F5B731';
  } else if (phase === 'ANSWER_REVEAL' && lastOutcome === 'correct') {
    primaryGlow = 'rgba(16, 185, 129, 0.30)';
    secondaryGlow = 'rgba(245, 183, 49, 0.22)';
    ringColor = '#10B981';
  } else if (
    (phase === 'ANSWER_REVEAL' && lastOutcome && lastOutcome !== 'correct') ||
    (phase === 'QUESTION_ACTIVE' && isUrgent)
  ) {
    primaryGlow = 'rgba(249, 115, 96, 0.28)';
    secondaryGlow = 'rgba(124, 58, 237, 0.22)';
    ringColor = '#F97360';
  } else if (phase === 'COUNTDOWN') {
    primaryGlow = 'rgba(245, 183, 49, 0.28)';
    secondaryGlow = 'rgba(37, 99, 235, 0.28)';
    ringColor = '#F5B731';
  }

  return (
    <div
      data-testid="studio-fallback-stage"
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden"
      style={{
        background: `radial-gradient(ellipse 80% 55% at 50% 12%, ${primaryGlow} 0%, rgba(15, 23, 54, 0.92) 48%, #070B1E 100%)`,
      }}
    >
      {/* Sweeping Studio Spotlights */}
      <div
        className="trc-beam-left absolute -top-20 left-[12%] h-[110vh] w-[26vw] min-w-[220px]"
        style={{
          background: `linear-gradient(180deg, ${primaryGlow} 0%, rgba(7, 11, 30, 0) 80%)`,
          clipPath: 'polygon(40% 0%, 60% 0%, 100% 100%, 0% 100%)',
        }}
      />
      <div
        className="trc-beam-right absolute -top-20 right-[12%] h-[110vh] w-[26vw] min-w-[220px]"
        style={{
          background: `linear-gradient(180deg, ${secondaryGlow} 0%, rgba(7, 11, 30, 0) 80%)`,
          clipPath: 'polygon(40% 0%, 60% 0%, 100% 100%, 0% 100%)',
        }}
      />

      {/* Architectural LED Wall Columns & Studio Floor Perspective SVG */}
      <svg
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 h-full w-full opacity-80"
      >
        <defs>
          <linearGradient id="trcLedPanelGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1E2B5E" stopOpacity="0.85" />
            <stop offset="55%" stopColor="#0F1736" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#070B1E" stopOpacity="0.98" />
          </linearGradient>
          <linearGradient id="trcStageFloorGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#131E46" stopOpacity="0.95" />
            <stop offset="100%" stopColor="#050816" stopOpacity="1" />
          </linearGradient>
          <radialGradient id="trcFloorReflection" cx="50%" cy="20%" r="60%">
            <stop offset="0%" stopColor={ringColor} stopOpacity="0.28" />
            <stop offset="100%" stopColor="#070B1E" stopOpacity="0" />
          </radialGradient>
        </defs>

        {/* Overhead Broadcast Truss */}
        <path
          d="M 120 42 Q 720 112 1320 42"
          fill="none"
          stroke="rgba(148, 163, 184, 0.28)"
          strokeWidth="6"
        />
        <path
          d="M 160 60 Q 720 126 1280 60"
          fill="none"
          stroke="rgba(56, 189, 248, 0.22)"
          strokeWidth="2"
        />

        {/* Curved Studio LED Screens */}
        {[
          { x: 110, y: 120, w: 190, h: 430 },
          { x: 330, y: 100, w: 220, h: 460 },
          { x: 580, y: 90, w: 280, h: 480 },
          { x: 890, y: 100, w: 220, h: 460 },
          { x: 1140, y: 120, w: 190, h: 430 },
        ].map((panel, i) => (
          <g key={i}>
            <rect
              x={panel.x}
              y={panel.y}
              width={panel.w}
              height={panel.h}
              rx="10"
              fill="url(#trcLedPanelGrad)"
              stroke="rgba(148, 163, 184, 0.22)"
              strokeWidth="2"
            />
            <line
              x1={panel.x + 18}
              y1={panel.y + 24}
              x2={panel.x + panel.w - 18}
              y2={panel.y + 24}
              stroke={ringColor}
              strokeOpacity="0.65"
              strokeWidth="3"
            />
            <line
              x1={panel.x + 18}
              y1={panel.y + panel.h - 24}
              x2={panel.x + panel.w - 18}
              y2={panel.y + panel.h - 24}
              stroke="#F5B731"
              strokeOpacity="0.45"
              strokeWidth="2"
            />
          </g>
        ))}

        {/* Polished Circular Studio Floor */}
        <path d="M 0 610 L 1440 610 L 1440 900 L 0 900 Z" fill="url(#trcStageFloorGrad)" />
        <ellipse
          cx="720"
          cy="730"
          rx="620"
          ry="150"
          fill="url(#trcFloorReflection)"
          stroke={ringColor}
          strokeOpacity="0.48"
          strokeWidth="3"
        />
        <ellipse
          cx="720"
          cy="730"
          rx="420"
          ry="92"
          fill="none"
          stroke="#F5B731"
          strokeOpacity="0.42"
          strokeWidth="2"
        />
        <ellipse
          cx="720"
          cy="730"
          rx="220"
          ry="46"
          fill="none"
          stroke="rgba(255, 255, 255, 0.16)"
          strokeWidth="1.5"
        />
      </svg>
    </div>
  );
};
