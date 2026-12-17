import {
  BASE_PROGRESS,
  HOME_FINISH_PROGRESS,
  HOME_LANE_START_PROGRESS,
  OUTER_TRACK_LENGTH,
  type LudoColor,
} from "./types";

/**
 * Traditional 15x15 Ludo board. Coordinates are (col, row) and mirror the Godot client
 * (`scripts/engine/ludo_board_coords.gd`); a parity test pins them to each other.
 */
export const OUTER_TRACK_GRID: ReadonlyArray<readonly [number, number]> = [
  [1, 6], [2, 6], [3, 6], [4, 6], [5, 6],
  [6, 5], [6, 4], [6, 3], [6, 2], [6, 1], [6, 0],
  [7, 0],
  [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5],
  [9, 6], [10, 6], [11, 6], [12, 6], [13, 6], [14, 6],
  [14, 7],
  [14, 8], [13, 8], [12, 8], [11, 8], [10, 8], [9, 8],
  [8, 9], [8, 10], [8, 11], [8, 12], [8, 13], [8, 14],
  [7, 14],
  [6, 14], [6, 13], [6, 12], [6, 11], [6, 10], [6, 9],
  [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8],
  [0, 7],
  [0, 6],
];

export const START_TRACK_INDEX: Readonly<Record<LudoColor, number>> = { 0: 0, 1: 13, 2: 26, 3: 39 };

export const HOME_LANE_GRID: Readonly<Record<LudoColor, ReadonlyArray<readonly [number, number]>>> = {
  0: [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  1: [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  2: [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
  3: [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
};

/** Default Classic safe squares: the four start squares plus the four star squares. */
export const CLASSIC_SAFE_SQUARES = [0, 8, 13, 21, 26, 34, 39, 47] as const;

/** Outer-track index for a colour at a given progress, or -1 when not on the outer track. */
export function outerTrackIndex(color: LudoColor, progress: number): number {
  if (progress < 0 || progress >= HOME_LANE_START_PROGRESS) return -1;
  return (START_TRACK_INDEX[color] + progress) % OUTER_TRACK_LENGTH;
}

export function isInBase(progress: number): boolean {
  return progress === BASE_PROGRESS;
}
export function isOnOuterTrack(progress: number): boolean {
  return progress >= 0 && progress < HOME_LANE_START_PROGRESS;
}
export function isInHomeLane(progress: number): boolean {
  return progress >= HOME_LANE_START_PROGRESS && progress < HOME_FINISH_PROGRESS;
}
export function isFinished(progress: number): boolean {
  return progress === HOME_FINISH_PROGRESS;
}

/** Colours used for a table of `count` players, clockwise from `firstColor`. 2 players sit opposite. */
export function colorsForPlayerCount(count: 2 | 3 | 4, firstColor: LudoColor = 0): LudoColor[] {
  const c = firstColor;
  if (count === 2) return [c, ((c + 2) % 4) as LudoColor];
  if (count === 3) return [c, ((c + 1) % 4) as LudoColor, ((c + 2) % 4) as LudoColor];
  return [c, ((c + 1) % 4) as LudoColor, ((c + 2) % 4) as LudoColor, ((c + 3) % 4) as LudoColor];
}
