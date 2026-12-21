/**
 * TRC ARENA — PENALTY CLASH
 * Reusable Production Visual Component
 * Cleanly decoupled from demonstration fixtures so Cursor can mount <PenaltyClashVisual />
 * directly inside The Remnant Clan (TRC) driven by real backend match state.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { getAssetHealthForGame } from '@/lib/assets/runtimeAssetHealth';
import {
  sanitizePublicPenaltyData,
  type MatchPhase,
  type PenaltyClashVisualProps,
  type PenaltyZone,
} from './types';
import { PenaltyClashEngine } from './engine/PenaltyClashEngine';
import { TitleScreen } from './ui/TitleScreen';
import { PenaltyHUD } from './ui/PenaltyHUD';
import './styles/penalty-clash.css';

export interface PenaltyClashVisualExtendedProps extends PenaltyClashVisualProps {
  onEnterArena?: () => void;
  hideHUD?: boolean;
  hideUtilityBar?: boolean;
  hideSelectionPad?: boolean;
  hudExtraBottom?: React.ReactNode;
  onCeremonyContinue?: () => void;
  children?: React.ReactNode;
}

export const PenaltyClashVisual: React.FC<PenaltyClashVisualExtendedProps> = ({
  data,
  lowData = false,
  muted = false,
  showTitleScreen = false,
  hideHUD = false,
  hideUtilityBar = false,
  hideSelectionPad = false,
  hudExtraBottom,
  onTargetSelect,
  onReplay,
  onPlaybackRateChange,
  onCameraRequest,
  onReset,
  onToggleMute,
  onToggleLowData,
  onEnterArena,
  onCeremonyContinue,
  children,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<PenaltyClashEngine | null>(null);

  const sanitizedData = useMemo(() => sanitizePublicPenaltyData(data), [data]);
  const [phase, setPhase] = useState<MatchPhase>(showTitleScreen ? 'title' : 'selection');
  const [charactersLoaded, setCharactersLoaded] = useState(false);
  const [characterLoadFailed, setCharacterLoadFailed] = useState(false);
  const [sceneError, setSceneError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState(0);

  const onTargetSelectRef = useRef(onTargetSelect);
  onTargetSelectRef.current = onTargetSelect;

  // Recreate the browser-only scene when quality changes or the player retries.
  // A WebGL failure must not take the entire match UI down with it.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    let active = true;
    let engine: PenaltyClashEngine | null = null;
    setCharacterLoadFailed(false);
    setCharactersLoaded(false);
    setSceneError(null);

    try {
      engine = new PenaltyClashEngine(
        el,
        sanitizedData,
        { lowData, muted, showTitleScreen },
        {
          onTargetSelect: (zone: PenaltyZone) => {
            if (active) onTargetSelectRef.current?.(zone);
          },
          onPhaseChange: (nextPhase) => {
            if (active) setPhase(nextPhase);
          },
          onStatusTick: (snap) => {
            if (!active) return;
            setCharactersLoaded(snap.charactersLoaded);
            if (!snap.charactersLoaded) {
              const failed = getAssetHealthForGame('trc-penalty-clash').some(
                (r) => r.required && r.status === 'failed',
              );
              if (failed) setCharacterLoadFailed(true);
            }
          },
          onFatalError: (error) => {
            if (!active) return;
            setSceneError(error.message.slice(0, 180));
          },
        },
      );
      engineRef.current = engine;
    } catch (error) {
      const message = error instanceof Error
        ? error.message
        : 'The browser could not start the 3D stadium.';
      console.error('[PenaltyClash] Unable to create the 3D scene:', error);
      engineRef.current = null;
      if (active) setSceneError(message.slice(0, 180));
      // Remove any canvas left behind by a partially completed scene build.
      el.replaceChildren();
    }

    return () => {
      active = false;
      engine?.dispose();
      if (engineRef.current === engine) engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lowData, reloadNonce]);

  // Synchronize incoming authoritative data & title mode into running engine
  useEffect(() => {
    engineRef.current?.updateData(sanitizedData, showTitleScreen);
  }, [sanitizedData, showTitleScreen]);

  // Synchronize global mute toggle
  useEffect(() => {
    engineRef.current?.setMuted(muted);
  }, [muted]);

  // Keep body data-state clean for automated verification and TRC shell hooks
  useEffect(() => {
    const bodyState = showTitleScreen
      ? 'title'
      : phase === 'trophy_ceremony'
        ? 'ceremony'
        : phase === 'result'
          ? 'result'
          : 'playing';
    document.body.dataset.state = bodyState;
    return () => {
      delete document.body.dataset.state;
    };
  }, [showTitleScreen, phase]);

  const handleEnter = () => {
    engineRef.current?.unlockAudio();
    onEnterArena?.();
  };

  return (
    <div
      className="pcg-penalty-clash-root"
      data-phase={phase}
      data-characters-loaded={charactersLoaded ? 'true' : 'false'}
      data-character-load-failed={characterLoadFailed ? 'true' : 'false'}
      data-low-data={lowData ? 'true' : 'false'}
      data-muted={muted ? 'true' : 'false'}
    >
      <div ref={containerRef} className="pcg-canvas-host" />

      {sceneError ? (
        <div
          role="alert"
          data-testid="pc-scene-error"
          className="absolute inset-x-4 top-20 z-30 mx-auto max-w-lg rounded-2xl border border-rose-400/50 bg-[#0A1024]/95 p-4 text-center text-sm text-white shadow-xl backdrop-blur"
        >
          <p className="font-semibold text-rose-200">The 3D stadium stopped.</p>
          <p className="mt-1 text-xs text-slate-300">
            Your match and the on-screen nine-zone controls are still available. Retry the stadium or switch to low-data mode.
          </p>
          <p className="mt-2 break-words text-[10px] text-slate-400">{sceneError}</p>
          <div className="mt-3 flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => setReloadNonce((n) => n + 1)}
              className="inline-flex min-h-9 items-center rounded-full bg-rose-300 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-rose-200"
            >
              Retry 3D Stadium
            </button>
            {!lowData && onToggleLowData ? (
              <button
                type="button"
                onClick={onToggleLowData}
                className="inline-flex min-h-9 items-center rounded-full border border-white/20 px-4 py-1.5 text-xs font-bold text-white hover:bg-white/10"
              >
                Switch to Low Data
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {characterLoadFailed && !charactersLoaded ? (
        <div
          role="alert"
          className="absolute inset-x-4 top-20 z-30 mx-auto max-w-md rounded-2xl border border-amber-400/50 bg-[#0A1024]/95 p-4 text-center text-sm text-white shadow-xl backdrop-blur"
        >
          <p className="font-semibold text-amber-200">
            Stadium player rigs did not finish loading.
          </p>
          <p className="mt-1 text-xs text-slate-300">
            The 3D stadium remains visible, but shooter and goalkeeper assets are currently unavailable.
          </p>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="mt-3 inline-flex min-h-9 items-center rounded-full bg-amber-400 px-4 py-1.5 text-xs font-bold text-slate-950 hover:bg-amber-300"
          >
            Retry 3D Characters
          </button>
        </div>
      ) : null}

      {showTitleScreen ? (
        <TitleScreen roundLabel={sanitizedData.roundLabel} onEnterArena={handleEnter} />
      ) : !hideHUD ? (
        <PenaltyHUD
          data={sanitizedData}
          phase={phase}
          lowData={lowData}
          muted={muted}
          hideUtilityBar={hideUtilityBar}
          hideSelectionPad={hideSelectionPad}
          hudExtraBottom={hudExtraBottom}
          onTargetSelect={onTargetSelect}
          onReplay={onReplay}
          onPlaybackRateChange={onPlaybackRateChange}
          onCameraRequest={onCameraRequest}
          onReset={onReset}
          onToggleMute={onToggleMute}
          onToggleLowData={onToggleLowData}
          onCeremonyContinue={onCeremonyContinue}
        />
      ) : null}

      {children}
    </div>
  );
};

export default PenaltyClashVisual;
