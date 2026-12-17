"use client";

import { HOME_LANE_GRID, OUTER_TRACK_GRID, outerTrackIndex, START_TRACK_INDEX } from "@/lib/games/ludo/board";
import { COLOR_NAMES, HOME_FINISH_PROGRESS, HOME_LANE_START_PROGRESS, type LudoColor, type LudoState } from "@/lib/games/ludo/types";

const FILL: Record<number, string> = { 0: "#e0443e", 1: "#2fae5b", 2: "#f0b429", 3: "#2f7fe0" };
const SOFT: Record<number, string> = { 0: "#f6b8b4", 1: "#b3e3c4", 2: "#f9e0a2", 3: "#b4d2f7" };
/** Corner (col,row) of each colour's 6x6 base. Mirrors the 3D board: Red top-left, Green top-right, Yellow bottom-right, Blue bottom-left. */
const BASE_ORIGIN: Record<number, [number, number]> = { 0: [0, 0], 1: [9, 0], 2: [9, 9], 3: [0, 9] };
const SLOT_OFFSETS: Array<[number, number]> = [
  [1.8, 1.8],
  [3.2, 1.8],
  [1.8, 3.2],
  [3.2, 3.2],
];

/** Where a token is drawn, in board cells (centre of the cell). */
export function tokenCell(color: LudoColor, progress: number, tokenIndex: number): [number, number] {
  if (progress < 0) {
    const [ox, oy] = BASE_ORIGIN[color];
    const [dx, dy] = SLOT_OFFSETS[tokenIndex % 4];
    return [ox + dx + 0.5, oy + dy + 0.5];
  }
  if (progress >= HOME_FINISH_PROGRESS) {
    // Finished tokens rest in the central triangle, nudged towards their own side.
    const toward: Record<number, [number, number]> = { 0: [-0.9, 0], 1: [0, -0.9], 2: [0.9, 0], 3: [0, 0.9] };
    const [tx, ty] = toward[color];
    return [7.5 + tx + (tokenIndex % 2) * 0.25, 7.5 + ty + Math.floor(tokenIndex / 2) * 0.25];
  }
  if (progress >= HOME_LANE_START_PROGRESS) {
    const [c, r] = HOME_LANE_GRID[color][progress - HOME_LANE_START_PROGRESS];
    return [c + 0.5, r + 0.5];
  }
  const [c, r] = OUTER_TRACK_GRID[outerTrackIndex(color, progress)];
  return [c + 0.5, r + 0.5];
}

/** Lightweight 2D spectator view used by the tournament grid. The full 3D game is one click away. */
export function LudoMiniBoard({ state, className = "" }: { state: LudoState; className?: string }) {
  const startCells = new Map<string, number>();
  for (const c of [0, 1, 2, 3] as const) {
    const [col, row] = OUTER_TRACK_GRID[START_TRACK_INDEX[c]];
    startCells.set(`${col},${row}`, c);
  }
  const active = state.phase === "game_over" ? null : state.players[state.currentPlayerIdx]?.color;
  const tokens = state.players.flatMap((p) => (state.tokens[p.color] ?? []).map((progress, i) => ({ color: p.color, progress, i })));
  return (
    <svg viewBox="0 0 15 15" className={`block aspect-square w-full rounded-lg bg-[#1b1f2a] ${className}`} role="img" aria-label={`Ludo table. ${state.players.map((p) => `${COLOR_NAMES[p.color]} ${p.name}`).join(", ")}`}>
      {([0, 1, 2, 3] as const).map((c) => (
        <rect key={`b${c}`} x={BASE_ORIGIN[c][0]} y={BASE_ORIGIN[c][1]} width={6} height={6} rx={0.6} fill={SOFT[c]} opacity={state.players.some((p) => p.color === c) ? 0.55 : 0.18} />
      ))}
      {OUTER_TRACK_GRID.map(([c, r], i) => {
        const start = startCells.get(`${c},${r}`);
        return <rect key={`t${i}`} x={c + 0.04} y={r + 0.04} width={0.92} height={0.92} rx={0.12} fill={start !== undefined ? FILL[start] : "#e9e6dd"} opacity={start !== undefined ? 0.9 : 0.95} />;
      })}
      {([0, 1, 2, 3] as const).flatMap((color) =>
        HOME_LANE_GRID[color].map(([c, r], i) => <rect key={`h${color}${i}`} x={c + 0.04} y={r + 0.04} width={0.92} height={0.92} rx={0.12} fill={FILL[color]} opacity={0.75} />)
      )}
      <rect x={6} y={6} width={3} height={3} rx={0.3} fill="#2b3142" />
      {tokens.map(({ color, progress, i }) => {
        const [cx, cy] = tokenCell(color, progress, i);
        // Tokens sharing a cell are fanned out slightly so stacks stay readable.
        const sameCell = tokens.filter((t) => t.progress === progress && t.progress >= 0 && t.progress < HOME_FINISH_PROGRESS && t.color === color && t.i < i).length;
        return <circle key={`k${color}${i}`} cx={cx + sameCell * 0.18} cy={cy - sameCell * 0.18} r={0.38} fill={FILL[color]} stroke={active === color ? "#ffffff" : "#10131a"} strokeWidth={active === color ? 0.14 : 0.08} />;
      })}
    </svg>
  );
}
