/**
 * TRC Danfo — Atmospheric Title Screen Over Live 3D Lagos World
 * Features custom inline <svg> Danfo emblem lockup over calm negative space,
 * clear primary Start CTA (`data-start="true"`), Enter/Space start handshake,
 * and single flat bottom control hint line.
 */

import React, { useEffect } from 'react';
import type { TRCPlayerIdentity } from '../bridge/TRCPlatformBridge';

interface TitleScreenProps {
  player: TRCPlayerIdentity;
  bridgeMode: 'trc_production' | 'local_development';
  hasSavedCareer: boolean;
  savedSummary?: {
    day: number;
    vehiclesCount: number;
    bankedNaira: number;
  };
  onContinueCareer: () => void;
  onStartNewCareer: () => void;
  onEnterSpectator: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  player,
  bridgeMode,
  hasSavedCareer,
  savedSummary,
  onContinueCareer,
  onStartNewCareer,
  onEnterSpectator,
}) => {
  // Bind Enter / Space to start immediately per Game Shell contract
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        if (hasSavedCareer) onContinueCareer();
        else onStartNewCareer();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [hasSavedCareer, onContinueCareer, onStartNewCareer]);

  return (
    <div className="absolute inset-0 z-20 flex flex-col justify-between pointer-events-none">
      {/* Measured left-side dark scrim keeping 55%+ right side open to the live 3D Lagos vista */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(102deg, rgba(11,13,18,0.92) 0%, rgba(11,13,18,0.72) 40%, rgba(11,13,18,0.12) 72%, rgba(11,13,18,0.02) 100%)',
        }}
      />

      {/* Top safe margin: clean unboxed player identity line */}
      <div
        className="relative z-10 flex items-center justify-between px-8 pt-6 text-xs text-neutral-100"
        style={{ textShadow: '0 1px 6px rgba(0,0,0,0.9)' }}
      >
        <div className="flex items-center gap-3">
          <span className="font-semibold text-white">{player.displayName}</span>
          <span aria-hidden="true" className="text-neutral-300">·</span>
          <span className="text-neutral-200">
            {bridgeMode === 'local_development'
              ? 'Local Development Adapter'
              : 'TRC Platform Connected'}
          </span>
        </div>
        <div className="text-neutral-100 font-medium">
          Lagos Mainland · Third Mainland Bridge · Carter Bridge · Marina Island
        </div>
      </div>

      {/* Main Asymmetric Left Lockup */}
      <div className="relative z-10 max-w-xl px-8 md:px-14 my-auto pointer-events-auto">
        {/* Bespoke Inline SVG TRC DANFO Emblem Lockup */}
        <svg
          viewBox="0 0 460 128"
          className="w-full max-w-[420px] h-auto mb-5"
          role="img"
          aria-label="TRC Danfo — Lagos Commercial Transport Simulation"
        >
          {/* Traditional Lagos Yellow Danfo twin black stripe motif */}
          <rect x="0" y="14" width="440" height="86" rx="4" fill="#f4b806" />
          <rect x="0" y="76" width="440" height="9" fill="#121316" />
          <rect x="0" y="90" width="440" height="5" fill="#121316" />
          {/* Front headlight silhouette emblem */}
          <rect x="16" y="28" width="24" height="36" rx="3" fill="#121316" />
          <circle cx="28" cy="40" r="6" fill="#fff3c4" />
          <rect x="20" y="52" width="16" height="5" rx="1" fill="#f4b806" />
          {/* Display wordmark */}
          <text
            x="56"
            y="66"
            fill="#121316"
            fontFamily="'Barlow Condensed', sans-serif"
            fontWeight="800"
            fontSize="54"
            letterSpacing="2"
          >
            TRC DANFO
          </text>
          <text
            x="4"
            y="120"
            fill="#e5e5e5"
            fontFamily="'Plus Jakarta Sans', sans-serif"
            fontWeight="600"
            fontSize="14"
            letterSpacing="2.4"
          >
            LAGOS 3D COMMERCIAL TRANSPORT SIMULATION
          </text>
        </svg>

        <p className="text-sm md:text-base text-neutral-300 leading-relaxed mb-7 max-w-md">
          Start with ₦480,000 capital, buy your first Keke Napep, navigate real Lagos traffic,
          hire conductors, master Island restrictions, and scale your fleet.
        </p>

        {/* Primary Action Stack (<= 3 actions) */}
        <div className="flex flex-wrap items-center gap-3">
          {hasSavedCareer ? (
            <>
              <button
                type="button"
                data-start="true"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onContinueCareer();
                }}
                className="px-6 py-3.5 bg-[#f4b806] hover:bg-[#ffca28] text-neutral-950 font-bold text-sm tracking-wide rounded transition-colors cursor-pointer whitespace-nowrap"
              >
                Continue Career
              </button>
              <button
                type="button"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onStartNewCareer();
                }}
                className="px-5 py-3.5 bg-neutral-900 hover:bg-neutral-800 border border-neutral-700 text-neutral-100 font-semibold text-sm rounded transition-colors cursor-pointer whitespace-nowrap"
              >
                New Career
              </button>
            </>
          ) : (
            <button
              type="button"
              data-start="true"
              onClick={(e) => {
                e.currentTarget.blur();
                onStartNewCareer();
              }}
              className="px-7 py-3.5 bg-[#f4b806] hover:bg-[#ffca28] text-neutral-950 font-bold text-sm tracking-wide rounded transition-colors cursor-pointer whitespace-nowrap"
            >
              Start Career
            </button>
          )}

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onEnterSpectator();
            }}
            className="px-5 py-3.5 bg-neutral-900/90 hover:bg-neutral-800 border border-neutral-700 text-neutral-200 font-medium text-sm rounded transition-colors cursor-pointer whitespace-nowrap"
          >
            Spectate Lagos
          </button>
        </div>

        {hasSavedCareer && savedSummary && (
          <div className="mt-4 text-xs text-neutral-400 font-mono-num">
            Saved Career · Day {savedSummary.day} · {savedSummary.vehiclesCount}{' '}
            {savedSummary.vehiclesCount === 1 ? 'Vehicle' : 'Vehicles'} · Banked ₦
            {savedSummary.bankedNaira.toLocaleString()}
          </div>
        )}
      </div>

      {/* Bottom Safe Margin: Single flat control-hint line */}
      <div
        className="relative z-10 px-8 pb-5 flex items-center justify-between text-xs text-neutral-200"
        style={{ textShadow: '0 1px 6px rgba(0,0,0,0.92)' }}
      >
        <span>
          WASD / Arrows Drive · Space Handbrake · E Interact · F Exit/Enter · C Camera · H Horn · Tab Operations · Esc Pause
        </span>
        <span className="hidden sm:inline text-white font-semibold">Enter or Space to Start</span>
      </div>
    </div>
  );
};
