/**
 * TRC ARENA — PENALTY CLASH
 * Reusable Production Visual Component
 * Cleanly decoupled from demonstration fixtures so Cursor can mount <PenaltyClashVisual />
 * directly inside The Remnant Clan (TRC) driven by real backend match state.
 */

import React, { useEffect, useMemo, useRef, useState } from 'react';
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

  const onTargetSelectRef = useRef(onTargetSelect);
  onTargetSelectRef.current = onTargetSelect;

  // Recreate WebGL scene only when lowData changes (genuine 3D rendering preserved in both modes)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const engine = new PenaltyClashEngine(
      el,
      sanitizedData,
      { lowData, muted, showTitleScreen },
      {
        onTargetSelect: (zone: PenaltyZone) => {
          onTargetSelectRef.current?.(zone);
        },
        onPhaseChange: (nextPhase) => {
          setPhase(nextPhase);
        },
        onStatusTick: (snap) => {
          setCharactersLoaded(snap.charactersLoaded);
        },
      },
    );

    engineRef.current = engine;
    return () => {
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lowData]);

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
      data-low-data={lowData ? 'true' : 'false'}
      data-muted={muted ? 'true' : 'false'}
    >
      <div ref={containerRef} className="pcg-canvas-host" />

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
