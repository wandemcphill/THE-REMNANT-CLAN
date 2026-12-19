import React from 'react';
import { Grid3X3, Lock } from 'lucide-react';
import type { EladaNumberTile } from '../../modes/elada-ladder/EladaLadderTypes';

interface NumberSelectionBoardProps {
  stage: 1 | 2;
  tiles: EladaNumberTile[];
  selectorName: string;
  isInteractive: boolean;
  onSelectTile: (tileNumber: number) => void;
}

export const NumberSelectionBoard: React.FC<NumberSelectionBoardProps> = ({
  stage,
  tiles,
  selectorName,
  isInteractive,
  onSelectTile,
}) => {
  const remainingCount = tiles.filter((t) => !t.used).length;

  const colsClass =
    tiles.length <= 15
      ? 'grid-cols-5 sm:grid-cols-5'
      : tiles.length <= 21
        ? 'grid-cols-5 sm:grid-cols-7'
        : tiles.length <= 30
          ? 'grid-cols-5 sm:grid-cols-6'
          : 'grid-cols-6 sm:grid-cols-7';

  return (
    <section
      data-testid={`elada-number-board-stage-${stage}`}
      aria-label={`Stage ${stage} numbered question board`}
      className="trc-panel-strong rounded-2xl p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
        <div>
          <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#F5B731]">
            <Grid3X3 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              Stage {stage} Board · {stage === 1 ? 'Individual Climb' : 'Choose & Challenge Opponent'}
            </span>
          </div>
          <h3 className="trc-display mt-0.5 text-base sm:text-lg font-extrabold text-white">
            {isInteractive
              ? `${selectorName}, Choose a Numbered Question Tile`
              : `Waiting for ${selectorName} to Pick a Number…`}
          </h3>
        </div>
        <span className="trc-mono rounded-lg border border-sky-400/40 bg-[#0A183D] px-2.5 py-1 text-xs font-bold text-sky-200">
          {remainingCount}/{tiles.length} Available
        </span>
      </div>

      <div className={`mt-3.5 grid gap-2 ${colsClass}`}>
        {tiles.map((tile) => {
          const disabled = tile.used || !isInteractive;
          return (
            <button
              key={tile.tileNumber}
              type="button"
              data-testid={`elada-tile-${tile.tileNumber}`}
              disabled={disabled}
              onClick={() => !disabled && onSelectTile(tile.tileNumber)}
              className={`relative flex min-h-[48px] sm:min-h-[54px] flex-col items-center justify-center rounded-xl border-2 trc-mono text-base sm:text-lg font-black transition-all ${
                tile.used
                  ? 'border-slate-800/80 bg-[#060B1E]/75 text-slate-600 cursor-not-allowed opacity-45'
                  : isInteractive
                    ? 'border-[#F5B731]/75 bg-gradient-to-b from-[#17285C] to-[#0B1538] text-white hover:border-[#FEF08A] hover:-translate-y-0.5 hover:shadow-[0_6px_18px_rgba(245,183,49,0.28)] cursor-pointer'
                    : 'border-slate-700/70 bg-[#0B1434]/90 text-slate-300 cursor-default'
              }`}
            >
              <span>{tile.tileNumber}</span>
              {tile.used && (
                <Lock className="absolute right-1.5 top-1.5 w-3 h-3 text-slate-600" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
};
