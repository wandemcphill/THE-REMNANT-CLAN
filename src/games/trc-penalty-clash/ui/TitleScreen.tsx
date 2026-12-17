/**
 * TRC ARENA — PENALTY CLASH
 * Broadcast Title Screen floating directly over the live 3D night stadium
 */

import React from 'react';
import { Play } from 'lucide-react';

interface TitleScreenProps {
  roundLabel: string;
  onEnterArena: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({ roundLabel, onEnterArena }) => {
  return (
    <div className="pcg-title-overlay" role="region" aria-label="TRC Arena Penalty Clash Title">
      <div className="pcg-title-overline">TRC ARENA · {roundLabel}</div>
      <h1 className="pcg-title-heading">PENALTY CLASH</h1>
      <button
        type="button"
        data-start="true"
        className="pcg-btn pcg-btn-gold pcg-title-cta"
        onClick={onEnterArena}
      >
        <Play size={16} fill="currentColor" />
        ENTER ARENA
      </button>
    </div>
  );
};
