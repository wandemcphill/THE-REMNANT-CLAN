import type { DropZoneState } from "@/lib/games/drop-zone";
import type { BracketMatchNode } from "@/lib/tournaments/brackets";

export interface BoardPoint {
  square: number;
  row: number;
  col: number;
  x: number;
  y: number;
}

export interface TokenMarker {
  playerId: string;
  square: number;
  x: number;
  y: number;
  slotIndex: number;
}

export interface ProjectedDropZoneLane {
  lane: number;
  multiplier: number;
  totalCoins: number;
  frontEdgeCoins: number;
  rowFillRatio: number;
  cells: number[];
}

export interface BracketRoundColumn {
  round: number;
  label: string;
  nodes: BracketMatchNode[];
}

export interface GroupedBracketView {
  upper: BracketRoundColumn[];
  lower: BracketRoundColumn[];
  thirdPlace: BracketMatchNode[];
  grandFinal: BracketMatchNode[];
}

/** Map a Dice Race square (1..100) onto a 500x500 boustrophedon 10x10 SVG grid. */
export function diceRaceSquareToPoint(square: number, boardSize = 500): BoardPoint {
  const clamped = Math.max(1, Math.min(100, Math.floor(square)));
  const zeroBased = clamped - 1;
  const rowFromBottom = Math.floor(zeroBased / 10);
  const offsetInRow = zeroBased % 10;
  // Even rows from bottom (1..10, 21..30) run left->right; odd rows (11..20) run right->left.
  const col = rowFromBottom % 2 === 0 ? offsetInRow : 9 - offsetInRow;
  const rowFromTop = 9 - rowFromBottom;
  const cell = boardSize / 10;

  return {
    square: clamped,
    row: rowFromTop,
    col,
    x: Number(((col + 0.5) * cell).toFixed(2)),
    y: Number(((rowFromTop + 0.5) * cell).toFixed(2)),
  };
}

/** Build a smooth SVG cubic Bezier curve for a Dice Race snake body from head -> tail. */
export function buildSnakePath(fromSquare: number, toSquare: number, boardSize = 500): string {
  const start = diceRaceSquareToPoint(fromSquare, boardSize);
  const end = diceRaceSquareToPoint(toSquare, boardSize);
  const midX = (start.x + end.x) / 2;
  const midY = (start.y + end.y) / 2;
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const sway = Math.max(24, Math.hypot(dx, dy) * 0.16);
  const cx1 = Number((start.x + dx * 0.25 + sway).toFixed(2));
  const cy1 = Number((start.y + dy * 0.25).toFixed(2));
  const cx2 = Number((end.x - dx * 0.25 - sway).toFixed(2));
  const cy2 = Number((midY + dy * 0.1).toFixed(2));
  return `M ${start.x} ${start.y} C ${cx1} ${cy1}, ${cx2} ${cy2}, ${end.x} ${end.y}`;
}

/** Compute ladder rail endpoints for two squares in a 500x500 SVG coordinate grid. */
export function buildLadderSegment(
  fromSquare: number,
  toSquare: number,
  boardSize = 500
): { x1: number; y1: number; x2: number; y2: number; midX: number; midY: number } {
  const start = diceRaceSquareToPoint(fromSquare, boardSize);
  const end = diceRaceSquareToPoint(toSquare, boardSize);
  return {
    x1: start.x,
    y1: start.y,
    x2: end.x,
    y2: end.y,
    midX: Number(((start.x + end.x) / 2).toFixed(2)),
    midY: Number(((start.y + end.y) / 2).toFixed(2)),
  };
}

/** Fan out tokens sharing a square so concurrent racers remain visible on both desktop and mobile. */
export function computeTokenPositions(
  positions: Record<string, number>,
  boardSize = 500
): TokenMarker[] {
  const grouped = new Map<number, string[]>();
  for (const [playerId, rawSquare] of Object.entries(positions)) {
    const sq = Math.max(1, Math.min(100, Math.floor(rawSquare)));
    const list = grouped.get(sq) ?? [];
    list.push(playerId);
    grouped.set(sq, list);
  }

  const offsets: Array<[number, number]> = [
    [0, 0],
    [-11, -8],
    [11, -8],
    [-11, 9],
    [11, 9],
  ];

  const markers: TokenMarker[] = [];
  for (const [square, players] of grouped.entries()) {
    const base = diceRaceSquareToPoint(square, boardSize);
    players.forEach((playerId, idx) => {
      const [ox, oy] = players.length === 1 ? offsets[0] : offsets[idx % offsets.length];
      markers.push({
        playerId,
        square,
        x: Number((base.x + ox).toFixed(2)),
        y: Number((base.y + oy).toFixed(2)),
        slotIndex: idx,
      });
    });
  }
  return markers;
}

/** Project Drop Zone / Roll & Drop matrix state into lightweight per-lane cards for SVG/HTML UI. */
export function projectDropZoneLanes(state: DropZoneState): ProjectedDropZoneLane[] {
  const { lanes, rows, cellCapacity, laneMultipliers } = state.config;
  const maxCoinsPerLane = Math.max(1, rows * cellCapacity);

  return Array.from({ length: lanes }, (_, lane) => {
    const cells = Array.from({ length: rows }, (__, r) => state.shelf[r]?.[lane] ?? 0);
    const totalCoins = cells.reduce((sum, n) => sum + n, 0);
    const frontEdgeCoins = cells[rows - 1] ?? 0;

    return {
      lane,
      multiplier: laneMultipliers[lane] ?? 1,
      totalCoins,
      frontEdgeCoins,
      rowFillRatio: Number(Math.min(1, totalCoins / maxCoinsPerLane).toFixed(3)),
      cells,
    };
  });
}

function groupByRound(nodes: BracketMatchNode[], prefix: string): BracketRoundColumn[] {
  const rounds = new Map<number, BracketMatchNode[]>();
  for (const node of nodes) {
    const bucket = rounds.get(node.round) ?? [];
    bucket.push(node);
    rounds.set(node.round, bucket);
  }

  return [...rounds.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([round, list]) => {
      const sorted = [...list].sort((a, b) => a.position - b.position);
      const named = sorted[0]?.label?.replace(/\s+\d+$/, "");
      return {
        round,
        label: named || `${prefix} Round ${round}`,
        nodes: sorted,
      };
    });
}

/** Group LeagueCircuit-compatible BracketMatchNode arrays into clean column sections. */
export function groupBracketRounds(nodes: BracketMatchNode[]): GroupedBracketView {
  const thirdPlace: BracketMatchNode[] = [];
  const grandFinal: BracketMatchNode[] = [];
  const upperNodes: BracketMatchNode[] = [];
  const lowerNodes: BracketMatchNode[] = [];

  for (const node of nodes) {
    if (node.key === "3P") {
      thirdPlace.push(node);
    } else if (node.bracket === "GRAND_FINAL" || node.key === "GF") {
      grandFinal.push(node);
    } else if (node.bracket === "LOWER") {
      lowerNodes.push(node);
    } else {
      upperNodes.push(node);
    }
  }

  return {
    upper: groupByRound(upperNodes, "Round"),
    lower: groupByRound(lowerNodes, "Lower"),
    thirdPlace,
    grandFinal,
  };
}
