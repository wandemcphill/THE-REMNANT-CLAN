"use client";

import type { SpectatorViewMode } from "@/lib/arena/projection";
import {
  DEFAULT_DICE_RACE_BOARD,
  type DiceRaceBoardConfig,
  type DiceRaceState,
} from "@/lib/games/dice-race";
import {
  buildLadderSegment,
  buildSnakePath,
  computeTokenPositions,
  diceRaceSquareToPoint,
} from "@/lib/games/board-stage";

export interface DiceRaceStageProps {
  state: DiceRaceState;
  playerNames?: Record<string, string>;
  board?: DiceRaceBoardConfig;
  mode: SpectatorViewMode;
  activeUserId?: string | null;
  lastRollSummary?: { playerId: string; roll: number; note?: string } | null;
  onRollDice?: () => void;
  disabled?: boolean;
}

const TOKEN_COLORS = ["#f59e0b", "#10b981", "#38bdf8", "#f43f5e", "#a855f7"];

export function DiceRaceStage({
  state,
  playerNames = {},
  board = DEFAULT_DICE_RACE_BOARD,
  mode,
  activeUserId,
  lastRollSummary,
  onRollDice,
  disabled = false,
}: DiceRaceStageProps) {
  const isLowData = mode === "low_data";
  const nameOf = (id: string) => playerNames[id] || id.slice(0, 8);
  const myRolls = activeUserId ? state.unlockedRolls[activeUserId] ?? 0 : 0;

  if (isLowData) {
    return (
      <section
        aria-label="Dice Race low-data view"
        className="rounded-3xl border border-amber-400/25 bg-black/75 p-4 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-amber-200/90">
          <span className="font-semibold uppercase tracking-wider">Dice Race · Low-Data</span>
          <span>Turn {state.turnCount}</span>
        </div>

        <ul className="space-y-1.5 text-sm">
          {state.playerIds.map((pid, idx) => (
            <li
              key={pid}
              className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-3 py-2"
            >
              <span className="font-medium text-zinc-100">
                <span
                  className="mr-2 inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: TOKEN_COLORS[idx % TOKEN_COLORS.length] }}
                />
                {nameOf(pid)}
              </span>
              <span className="font-mono text-xs text-amber-200">
                Sq {state.positions[pid] ?? 1}/{board.winningSquare} · {state.unlockedRolls[pid] ?? 0} rolls
              </span>
            </li>
          ))}
        </ul>

        {lastRollSummary ? (
          <p className="text-xs text-zinc-300">
            Last roll: <strong className="text-white">{nameOf(lastRollSummary.playerId)}</strong> rolled{" "}
            <strong className="text-amber-300">{lastRollSummary.roll}</strong>
            {lastRollSummary.note ? ` · ${lastRollSummary.note}` : ""}
          </p>
        ) : null}

        {activeUserId && state.status === "live" && onRollDice ? (
          <button
            type="button"
            disabled={disabled || myRolls < 1}
            onClick={onRollDice}
            className="w-full rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-black disabled:opacity-45"
          >
            Roll Dice ({myRolls} unlocked)
          </button>
        ) : null}
      </section>
    );
  }

  const tokens = computeTokenPositions(state.positions, 500);
  const squares = Array.from({ length: 100 }, (_, i) => i + 1);

  return (
    <section
      aria-label="Dice Race board"
      className="rounded-3xl border border-amber-400/25 bg-gradient-to-b from-zinc-900 to-black p-4 space-y-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300">
        <span className="font-semibold uppercase tracking-wider text-amber-200">
          Dice Race · {state.status === "completed" ? "Finished" : "Live Board"}
        </span>
        {lastRollSummary ? (
          <span>
            {nameOf(lastRollSummary.playerId)} rolled {lastRollSummary.roll}
            {lastRollSummary.note ? ` (${lastRollSummary.note})` : ""}
          </span>
        ) : (
          <span>First to square {board.winningSquare} wins</span>
        )}
      </div>

      <svg viewBox="0 0 500 500" role="img" aria-label="100-square Dice Race board" className="w-full rounded-2xl border border-white/10 bg-zinc-950">
        {squares.map((sq) => {
          const pt = diceRaceSquareToPoint(sq, 500);
          const x = pt.col * 50;
          const y = pt.row * 50;
          const isEven = (pt.row + pt.col) % 2 === 0;
          return (
            <g key={sq}>
              <rect
                x={x}
                y={y}
                width={50}
                height={50}
                fill={sq === board.winningSquare ? "rgba(245,158,11,0.22)" : isEven ? "rgba(255,255,255,0.03)" : "rgba(255,255,255,0.06)"}
                stroke="rgba(255,255,255,0.08)"
              />
              <text x={x + 5} y={y + 13} fill="#a1a1aa" fontSize="9">
                {sq}
              </text>
            </g>
          );
        })}

        {Object.entries(board.ladders).map(([fromStr, to]) => {
          const seg = buildLadderSegment(Number(fromStr), to, 500);
          return (
            <line
              key={`l-${fromStr}`}
              x1={seg.x1}
              y1={seg.y1}
              x2={seg.x2}
              y2={seg.y2}
              stroke="#10b981"
              strokeWidth={3.5}
              strokeDasharray="6 4"
              strokeOpacity={0.8}
            />
          );
        })}

        {Object.entries(board.snakes).map(([fromStr, to]) => (
          <path
            key={`s-${fromStr}`}
            d={buildSnakePath(Number(fromStr), to, 500)}
            fill="none"
            stroke="#f43f5e"
            strokeWidth={3.5}
            strokeLinecap="round"
            strokeOpacity={0.8}
          />
        ))}

        {tokens.map((tok) => {
          const pIdx = Math.max(0, state.playerIds.indexOf(tok.playerId));
          const color = TOKEN_COLORS[pIdx % TOKEN_COLORS.length];
          return (
            <g key={tok.playerId}>
              <circle cx={tok.x} cy={tok.y} r={11} fill={color} stroke="#09090b" strokeWidth={2.5} />
              <text x={tok.x} y={tok.y + 3.5} textAnchor="middle" fill="#09090b" fontSize="9" fontWeight="bold">
                {nameOf(tok.playerId).slice(0, 2).toUpperCase()}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-2">
          {state.playerIds.map((pid, idx) => (
            <span
              key={pid}
              className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-zinc-200"
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                style={{ backgroundColor: TOKEN_COLORS[idx % TOKEN_COLORS.length] }}
              />
              {nameOf(pid)}: {state.positions[pid] ?? 1}
            </span>
          ))}
        </div>

        {activeUserId && state.status === "live" && onRollDice ? (
          <button
            type="button"
            disabled={disabled || myRolls < 1}
            onClick={onRollDice}
            className="rounded-xl bg-amber-400 px-4 py-2 text-sm font-bold text-black hover:bg-amber-300 disabled:opacity-45"
          >
            Roll Dice ({myRolls})
          </button>
        ) : null}
      </div>
    </section>
  );
}
