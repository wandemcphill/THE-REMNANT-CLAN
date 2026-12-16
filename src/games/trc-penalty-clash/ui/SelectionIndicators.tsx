/**
 * TRC ARENA — PENALTY CLASH
 * Private Target Zone Selector & Concealed Lock Status Indicator
 * Enforces strict privacy: NEVER renders or exposes opposing player's chosen zone before reveal.
 */

import React from 'react';
import { Crosshair, Lock } from 'lucide-react';
import {
  PENALTY_ZONE_METADATA,
  canParticipantSelectTarget,
  getZoneMetadata,
  type PenaltyClashData,
  type PenaltyZone,
} from '../types';

interface SelectionIndicatorsProps {
  data: PenaltyClashData;
  onTargetSelect?: (zone: PenaltyZone) => void;
}

export const SelectionIndicators: React.FC<SelectionIndicatorsProps> = ({ data, onTargetSelect }) => {
  if (data.revealAuthorised) return null;

  const canSelect = canParticipantSelectTarget(data);
  const isKeeper = data.participantRole === 'goalkeeper';
  const accent = isKeeper ? '#2CEAA3' : '#F5C542';
  const roleLabel =
    data.participantRole === 'shooter'
      ? 'SHOOTER TARGET'
      : data.participantRole === 'goalkeeper'
        ? 'DIVE COVERAGE'
        : 'SPECTATOR VIEW';

  const selectedMeta = data.localSelectedZone !== null ? getZoneMetadata(data.localSelectedZone) : null;

  return (
    <div className="pcg-selection-pad pcg-interactive" data-testid="selection-indicators">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
        <span
          className="pcg-font-display"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 5,
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: '0.09em',
            color: accent,
          }}
        >
          {canSelect ? <Crosshair size={13} /> : <Lock size={13} />}
          {roleLabel}
        </span>
        {selectedMeta && (
          <span
            className="pcg-font-mono"
            style={{ fontSize: 11, fontWeight: 700, color: '#ffffff' }}
            data-testid="local-selected-zone"
          >
            {selectedMeta.shortCode}
          </span>
        )}
      </div>

      {data.participantRole === 'spectator' ? (
        <div style={{ marginTop: 8, fontSize: 11, color: '#9BA3B4', lineHeight: 1.4 }}>
          Concealed selections in progress. Waiting for authoritative reveal.
        </div>
      ) : (
        <>
          <div className="pcg-zone-grid" role="group" aria-label="Goal Target Zones">
            {PENALTY_ZONE_METADATA.map((z) => {
              const selected = data.localSelectedZone === z.zone;
              return (
                <button
                  key={z.zone}
                  type="button"
                  disabled={!canSelect}
                  data-zone={z.zone}
                  className={`pcg-zone-btn ${selected ? 'is-selected' : ''} ${isKeeper ? 'is-keeper' : ''}`}
                  onClick={() => onTargetSelect?.(z.zone)}
                  title={`${z.label} (${z.shortCode})`}
                >
                  {z.shortCode}
                </button>
              );
            })}
          </div>
          <div style={{ marginTop: 7, fontSize: 10, color: '#9BA3B4', letterSpacing: '0.04em' }}>
            {canSelect
              ? 'CLICK 3D GOAL OR GRID TO LOCK ZONE'
              : 'SELECTION CONCEALED · AWAITING REVEAL'}
          </div>
        </>
      )}
    </div>
  );
};
