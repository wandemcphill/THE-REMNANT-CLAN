/**
 * TRC ARENA — PENALTY CLASH
 * Authoritative Outcome Result Banner
 * Strictly displays data.reveal.officialOutcome ('GOAL' or 'SAVE') — never recomputes outcome locally.
 */

import React from 'react';
import {
  SHOT_TECHNIQUE_META,
  getZoneMetadata,
  type AuthorisedRevealPayload,
  type MatchPhase,
} from '../types';

interface ResultPresentationProps {
  reveal: AuthorisedRevealPayload | null;
  revealAuthorised: boolean;
  phase: MatchPhase;
  shooterName: string;
  goalkeeperName: string;
}

export const ResultPresentation: React.FC<ResultPresentationProps> = ({
  reveal,
  revealAuthorised,
  phase,
  shooterName,
  goalkeeperName,
}) => {
  if (!revealAuthorised || !reveal) return null;
  if (phase !== 'reveal_impact' && phase !== 'result') return null;

  const isGoal = reveal.officialOutcome === 'GOAL';
  const shotZone = getZoneMetadata(reveal.revealedShooterZone);
  const diveZone = getZoneMetadata(reveal.revealedGoalkeeperZone);
  const techLabel = SHOT_TECHNIQUE_META[reveal.shotTechnique]?.label ?? reveal.shotTechnique;
  const footLabel = reveal.dominantFoot === 'left' ? 'Left Foot' : 'Right Foot';

  return (
    <div
      className={`pcg-result-banner ${isGoal ? 'is-goal' : 'is-save'}`}
      role="status"
      aria-live="assertive"
      data-testid="official-result-banner"
      data-outcome={reveal.officialOutcome}
    >
      <div
        className="pcg-font-display"
        style={{
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: '0.2em',
          color: isGoal ? '#FF4D2E' : '#2CEAA3',
          marginBottom: 4,
        }}
      >
        OFFICIAL CALL · {techLabel.toUpperCase()} · {footLabel.toUpperCase()}
      </div>
      <h2
        className="pcg-result-title"
        style={{ color: isGoal ? '#F5C542' : '#2CEAA3' }}
      >
        {reveal.officialOutcome}
      </h2>
      <div
        className="pcg-font-mono"
        style={{
          marginTop: 7,
          fontSize: 11,
          color: '#d4dae6',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 10,
          fontVariantNumeric: 'tabular-nums',
        }}
      >
        <span>
          {shooterName}: <strong style={{ color: '#F5C542' }}>{shotZone.shortCode}</strong>
        </span>
        <span style={{ opacity: 0.35 }}>·</span>
        <span>
          {goalkeeperName}: <strong style={{ color: '#2CEAA3' }}>{diveZone.shortCode}</strong>
        </span>
      </div>
    </div>
  );
};
