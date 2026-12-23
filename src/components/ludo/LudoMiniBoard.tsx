"use client";

import { HOME_LANE_GRID, OUTER_TRACK_GRID, outerTrackIndex, START_TRACK_INDEX } from "@/lib/games/ludo/board";
import { COLOR_NAMES, HOME_FINISH_PROGRESS, HOME_LANE_START_PROGRESS, type LegalMove, type LudoColor, type LudoState } from "@/lib/games/ludo/types";

const FILL: Record<number, string> = { 0: "#e0443e", 1: "#2fae5b", 2: "#f0b429", 3: "#2f7fe0" };
const SOFT: Record<number, string> = { 0: "#f6b8b4", 1: "#b3e3c4", 2: "#f9e0a2", 3: "#b4d2f7" };
const BASE_ORIGIN: Record<number, [number, number]> = { 0: [0, 0], 1: [9, 0], 2: [9, 9], 3: [0, 9] };
const SLOT_OFFSETS: Array<[number, number]> = [[1.8, 1.8], [3.2, 1.8], [1.8, 3.2], [3.2, 3.2]];
const HOME_FINISH_GRID: Readonly<Record<number, ReadonlyArray<readonly [number, number]>>> = {
  // Matches clients/trc-ludo-3d/scripts/engine/ludo_board_coords.gd (SVG cell-centre offset +0.5).
  0: [[6.55, 7.05], [6.55, 7.95], [6.98, 7.28], [6.98, 7.72]],
  1: [[7.05, 6.55], [7.95, 6.55], [7.28, 6.98], [7.72, 6.98]],
  2: [[8.45, 7.05], [8.45, 7.95], [8.02, 7.28], [8.02, 7.72]],
  3: [[7.05, 8.45], [7.95, 8.45], [7.28, 8.02], [7.72, 8.02]],
};

/** Where a token is drawn, in board cells (centre of the cell). */
export function tokenCell(color: LudoColor, progress: number, tokenIndex: number): [number, number] {
  if (progress < 0) {
    const [ox, oy] = BASE_ORIGIN[color];
    const [dx, dy] = SLOT_OFFSETS[tokenIndex % 4];
    return [ox + dx + 0.5, oy + dy + 0.5];
  }
  if (progress >= HOME_FINISH_PROGRESS) {
    const [c, r] = HOME_FINISH_GRID[color][tokenIndex % 4];
    return [c, r];
  }
  if (progress >= HOME_LANE_START_PROGRESS) {
    const [c, r] = HOME_LANE_GRID[color][progress - HOME_LANE_START_PROGRESS];
    return [c + 0.5, r + 0.5];
  }
  const [c, r] = OUTER_TRACK_GRID[outerTrackIndex(color, progress)];
  return [c + 0.5, r + 0.5];
}

export function LudoMiniBoard({
  state,
  className = "",
  selectableMoves = [],
  onSelectToken,
}: {
  state: LudoState;
  className?: string;
  selectableMoves?: LegalMove[];
  onSelectToken?: (tokenIndex: number) => void;
}) {
  const startCells = new Map<string, number>();
  for (const c of [0, 1, 2, 3] as const) {
    const [col, row] = OUTER_TRACK_GRID[START_TRACK_INDEX[c]];
    startCells.set(col + "," + row, c);
  }
  const active = state.phase === "game_over" ? null : state.players[state.currentPlayerIdx]?.color;
  const tokens = state.players.flatMap((p) => (state.tokens[p.color] ?? []).map((progress, i) => ({ color: p.color, progress, i })));
  const selectable = new Set(selectableMoves.map((move) => move.color + ":" + move.tokenIndex));

  return (
    <div className="mx-auto w-full max-w-[620px] rounded-2xl border border-white/10 bg-[#172126] p-2 sm:p-3">
      <svg viewBox="0 0 15 15" className={"block aspect-square w-full rounded-xl " + className} role="group" aria-label={"Ludo board. " + state.players.map((p) => COLOR_NAMES[p.color] + ": " + p.name).join(", ")}>
        <rect x="0" y="0" width="15" height="15" rx="0.5" fill="#e9e6dd" />
        {([0, 1, 2, 3] as const).map((c) => (
          <g key={"b" + c}>
            <rect x={BASE_ORIGIN[c][0]} y={BASE_ORIGIN[c][1]} width={6} height={6} rx={0.6} fill={SOFT[c]} opacity={state.players.some((p) => p.color === c) ? 1 : 0.34} />
            <rect x={BASE_ORIGIN[c][0] + 0.8} y={BASE_ORIGIN[c][1] + 0.8} width={4.4} height={4.4} rx={0.7} fill="#fffdf8" stroke={FILL[c]} strokeWidth="0.08" />
            {SLOT_OFFSETS.map(([dx, dy], i) => (
              <circle key={i} cx={BASE_ORIGIN[c][0] + dx + 0.5} cy={BASE_ORIGIN[c][1] + dy + 0.5} r="0.43" fill={SOFT[c]} stroke={FILL[c]} strokeWidth="0.1" />
            ))}
          </g>
        ))}
        {OUTER_TRACK_GRID.map(([c, r], i) => {
          const start = startCells.get(c + "," + r);
          return <rect key={"t" + i} x={c + 0.04} y={r + 0.04} width={0.92} height={0.92} rx={0.12} fill={start !== undefined ? FILL[start] : "#fffdf8"} stroke="#b6b2aa" strokeWidth="0.045" />;
        })}
        {([0, 1, 2, 3] as const).flatMap((color) =>
          HOME_LANE_GRID[color].map(([c, r], i) => <rect key={"h" + color + i} x={c + 0.04} y={r + 0.04} width={0.92} height={0.92} rx={0.12} fill={SOFT[color]} stroke={FILL[color]} strokeWidth="0.08" />)
        )}
        <path d="M6 6 L7.5 7.5 L9 6 L9 9 L6 9 Z" fill="#d8d4cb" stroke="#9b978f" strokeWidth="0.06" />
        <path d="M6 6 L7.5 7.5 L6 9 Z" fill={FILL[0]} opacity="0.9" />
        <path d="M6 6 L9 6 L7.5 7.5 Z" fill={FILL[1]} opacity="0.9" />
        <path d="M9 6 L9 9 L7.5 7.5 Z" fill={FILL[2]} opacity="0.9" />
        <path d="M6 9 L7.5 7.5 L9 9 Z" fill={FILL[3]} opacity="0.9" />
        {tokens.map(({ color, progress, i }) => {
          const [cx, cy] = tokenCell(color, progress, i);
          const sameCell = tokens.filter((t) => t.progress === progress && t.progress >= 0 && t.progress < HOME_FINISH_PROGRESS && t.color === color && t.i < i).length;
          const x = cx + sameCell * 0.18;
          const y = cy - sameCell * 0.18;
          const isSelectable = selectable.has(color + ":" + i);
          const highlighted = active === color && isSelectable;
          return (
            <g key={"k" + color + i} className={isSelectable ? "cursor-pointer" : ""} onClick={isSelectable ? () => onSelectToken?.(i) : undefined} role={isSelectable ? "button" : undefined} tabIndex={isSelectable ? 0 : undefined} onKeyDown={isSelectable ? (event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onSelectToken?.(i); } } : undefined} aria-label={isSelectable ? "Move " + COLOR_NAMES[color] + " token " + (i + 1) : undefined}>
              {highlighted ? <circle cx={x} cy={y} r="0.58" fill="none" stroke="#16a34a" strokeWidth="0.13" /> : null}
              <circle cx={x} cy={y} r="0.37" fill={FILL[color]} stroke={active === color ? "#ffffff" : "#30343b"} strokeWidth={active === color ? 0.13 : 0.08} />
              <circle cx={x - 0.1} cy={y - 0.1} r="0.08" fill="#ffffff" opacity="0.55" />
            </g>
          );
        })}
      </svg>
      {selectableMoves.length > 0 ? <p className="mt-2 text-center text-[11px] text-emerald-200">Highlighted tokens are legal moves. Tap a token to move it.</p> : null}
    </div>
  );
}
