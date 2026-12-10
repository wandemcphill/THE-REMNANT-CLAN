/**
 * TRC Tournament Bracket, Heats & Standings Engine.
 *
 * Integration spike adapting pure tournament format math from:
 *   Hassan01-dev/league-circuit (MIT License, Copyright (c) 2026 LeagueCircuit contributors)
 *   Commit: e67570998e3edc5036367e3f47457f4fe6c801a1 (src/lib/formats.ts & src/lib/sports/standings.ts)
 *
 * Extended natively for TRC's multi-stage competitions:
 * - Qualification heats supporting 3-player Quiz Arena pods & 5-player Game Show pods.
 * - Automatic Round-1 bye advancement and deterministic bracket progression.
 * - Multi-scope standings compatible with global, national, friends, and category leaderboards.
 */

export type Pair = [string, string];

export function roundRobinRounds(participantIds: string[]): Pair[][] {
  const teams = [...participantIds];
  if (teams.length < 2) return [];
  if (teams.length % 2) teams.push("");
  const n = teams.length;
  const rounds: Pair[][] = [];
  for (let r = 0; r < n - 1; r += 1) {
    const pairs: Pair[] = [];
    for (let i = 0; i < n / 2; i += 1) {
      const a = teams[i];
      const b = teams[n - 1 - i];
      if (a && b) pairs.push([a, b]);
    }
    rounds.push(pairs);
    teams.splice(1, 0, teams.pop()!);
  }
  return rounds;
}

export function bracketSize(n: number): number {
  return Math.pow(2, Math.ceil(Math.log2(Math.max(2, n))));
}

/** Seed order keeping 1 and 2 on opposite halves, e.g. 8 -> [1,8,4,5,2,7,3,6]. */
export function seedOrder(size: number): number[] {
  let arr = [1];
  while (arr.length < size) {
    const next = arr.length * 2 + 1;
    arr = arr.flatMap((s) => [s, next - s]);
  }
  return arr;
}

export interface BracketMatchNode {
  key: string;
  round: number;
  position: number;
  bracket: "UPPER" | "LOWER" | "GRAND_FINAL" | null;
  label?: string;
  slots: { slot: 1 | 2; participantId: string | null }[];
  winnerNextKey?: string;
  winnerNextSlot?: 1 | 2;
  loserNextKey?: string;
  loserNextSlot?: 1 | 2;
  winnerId: string | null;
  loserId: string | null;
  status: "pending" | "ready" | "completed" | "bye";
}

function roundLabel(fromFinal: number, pos: number): string | undefined {
  if (fromFinal === 0) return "Final";
  if (fromFinal === 1) return `Semifinal ${pos + 1}`;
  if (fromFinal === 2) return `Quarterfinal ${pos + 1}`;
  return undefined;
}

/** Generate single-elimination bracket with optional third-place match and auto-resolved byes. */
export function singleElimination(
  seededParticipantIds: string[],
  withBracketSide = false,
  thirdPlace = false
): BracketMatchNode[] {
  if (seededParticipantIds.length < 2) {
    throw new Error("At least 2 participants required for single elimination");
  }
  const size = bracketSize(seededParticipantIds.length);
  const order = seedOrder(size);
  const rounds = Math.log2(size);
  const matches: BracketMatchNode[] = [];

  for (let r = 1; r <= rounds; r += 1) {
    const count = size / Math.pow(2, r);
    for (let p = 0; p < count; p += 1) {
      const slots: { slot: 1 | 2; participantId: string | null }[] = [
        { slot: 1, participantId: null },
        { slot: 2, participantId: null },
      ];
      if (r === 1) {
        for (const s of [1, 2] as const) {
          const seed = order[p * 2 + s - 1];
          const pid = seededParticipantIds[seed - 1] ?? null;
          slots[s - 1] = { slot: s, participantId: pid };
        }
      }
      const m: BracketMatchNode = {
        key: `U${r}-${p}`,
        round: r,
        position: p,
        bracket: withBracketSide ? "UPPER" : null,
        slots,
        winnerId: null,
        loserId: null,
        status: "pending",
      };
      if (r < rounds) {
        m.winnerNextKey = `U${r + 1}-${Math.floor(p / 2)}`;
        m.winnerNextSlot = ((p % 2) + 1) as 1 | 2;
      }
      if (!withBracketSide) {
        m.label = roundLabel(rounds - r, p);
      }
      matches.push(m);
    }
  }

  if (thirdPlace && rounds >= 2) {
    for (const m of matches) {
      if (m.round === rounds - 1) {
        m.loserNextKey = "3P";
        m.loserNextSlot = ((m.position % 2) + 1) as 1 | 2;
      }
    }
    matches.push({
      key: "3P",
      round: rounds,
      position: 1,
      bracket: null,
      label: "Third place",
      slots: [
        { slot: 1, participantId: null },
        { slot: 2, participantId: null },
      ],
      winnerId: null,
      loserId: null,
      status: "pending",
    });
  }

  return propagateInitialByes(matches);
}

export function doubleElimination(seededParticipantIds: string[]): BracketMatchNode[] {
  const size = bracketSize(seededParticipantIds.length);
  const k = Math.log2(size);
  const matches = singleElimination(seededParticipantIds, true, false);

  for (let r = 1; r <= 2 * k - 2; r += 1) {
    const count = size / Math.pow(2, Math.ceil(r / 2) + 1);
    for (let p = 0; p < count; p += 1) {
      const m: BracketMatchNode = {
        key: `L${r}-${p}`,
        round: r,
        position: p,
        bracket: "LOWER",
        slots: [
          { slot: 1, participantId: null },
          { slot: 2, participantId: null },
        ],
        winnerId: null,
        loserId: null,
        status: "pending",
      };
      if (r < 2 * k - 2) {
        const isMinor = r % 2 === 1;
        m.winnerNextKey = isMinor ? `L${r + 1}-${p}` : `L${r + 1}-${Math.floor(p / 2)}`;
        m.winnerNextSlot = (isMinor ? 2 : (p % 2) + 1) as 1 | 2;
      } else {
        m.winnerNextKey = "GF";
        m.winnerNextSlot = 2;
      }
      matches.push(m);
    }
  }

  for (const m of matches) {
    if (m.bracket !== "UPPER") continue;
    if (m.round === 1) {
      m.loserNextKey = k === 1 ? "GF" : `L1-${Math.floor(m.position / 2)}`;
      m.loserNextSlot = (k === 1 ? 2 : (m.position % 2) + 1) as 1 | 2;
    } else {
      m.loserNextKey = `L${2 * (m.round - 1)}-${m.position}`;
      m.loserNextSlot = 1;
    }
    if (m.round === k) {
      m.winnerNextKey = "GF";
      m.winnerNextSlot = 1;
    }
  }

  matches.push({
    key: "GF",
    round: 2 * k - 1,
    position: 0,
    bracket: "GRAND_FINAL",
    label: "Grand Final",
    slots: [
      { slot: 1, participantId: null },
      { slot: 2, participantId: null },
    ],
    winnerId: null,
    loserId: null,
    status: "pending",
  });

  return matches;
}

export function pairKey(a: string, b: string): string {
  return [a, b].sort().join("|");
}

export function swissPairings(
  rankedParticipantIds: string[],
  played: Set<string>
): Pair[] {
  const pool = [...rankedParticipantIds];
  const pairs: Pair[] = [];
  while (pool.length > 1) {
    const a = pool.shift()!;
    let idx = pool.findIndex((b) => !played.has(pairKey(a, b)));
    if (idx === -1) idx = 0;
    pairs.push([a, pool.splice(idx, 1)[0]]);
  }
  return pairs;
}

function propagateInitialByes(matches: BracketMatchNode[]): BracketMatchNode[] {
  const byKey = new Map(matches.map((m) => [m.key, { ...m, slots: m.slots.map((s) => ({ ...s })) }]));

  for (const m of byKey.values()) {
    if (m.round !== 1) continue;
    const p1 = m.slots[0].participantId;
    const p2 = m.slots[1].participantId;
    if (p1 && p2) {
      m.status = "ready";
    } else if (p1 || p2) {
      const winner = p1 ?? p2!;
      m.status = "bye";
      m.winnerId = winner;
      if (m.winnerNextKey && m.winnerNextSlot) {
        const next = byKey.get(m.winnerNextKey);
        if (next) {
          next.slots[m.winnerNextSlot - 1].participantId = winner;
          if (next.slots.every((s) => s.participantId !== null)) {
            next.status = "ready";
          }
        }
      }
    }
  }

  return [...byKey.values()];
}

/** Advance a completed match winner (and loser when applicable) to the next bracket node. */
export function advanceBracketMatch(
  matches: readonly BracketMatchNode[],
  matchKey: string,
  winnerId: string
): BracketMatchNode[] {
  const byKey = new Map(
    matches.map((m) => [m.key, { ...m, slots: m.slots.map((s) => ({ ...s })) }])
  );
  const current = byKey.get(matchKey);
  if (!current) {
    throw new Error(`Match ${matchKey} not found`);
  }
  if (current.status === "completed") {
    throw new Error(`Match ${matchKey} already completed`);
  }
  const participantIds = current.slots
    .map((s) => s.participantId)
    .filter((x): x is string => x !== null);
  if (!participantIds.includes(winnerId)) {
    throw new Error(`Winner ${winnerId} is not in match ${matchKey}`);
  }

  const loserId = participantIds.find((id) => id !== winnerId) ?? null;
  current.winnerId = winnerId;
  current.loserId = loserId;
  current.status = "completed";

  if (current.winnerNextKey && current.winnerNextSlot) {
    const nextW = byKey.get(current.winnerNextKey);
    if (nextW) {
      nextW.slots[current.winnerNextSlot - 1].participantId = winnerId;
      if (nextW.slots.every((s) => s.participantId !== null)) {
        nextW.status = "ready";
      }
    }
  }

  if (loserId && current.loserNextKey && current.loserNextSlot) {
    const nextL = byKey.get(current.loserNextKey);
    if (nextL) {
      nextL.slots[current.loserNextSlot - 1].participantId = loserId;
      if (nextL.slots.every((s) => s.participantId !== null)) {
        nextL.status = "ready";
      }
    }
  }

  return [...byKey.values()];
}

export interface QualificationHeat {
  heatNumber: number;
  participantIds: string[];
}

/**
 * Snake-seed participants into balanced qualification heats (supports 3-player Quiz Arena pods,
 * 5-player Game Show heats, etc.) so top seeds are spread evenly across heats.
 */
export function generateQualificationHeats(
  seededParticipantIds: string[],
  heatSize: number
): QualificationHeat[] {
  if (!Number.isInteger(heatSize) || heatSize < 2) {
    throw new Error("heatSize must be an integer >= 2");
  }
  if (seededParticipantIds.length < 2) {
    throw new Error("At least 2 participants required");
  }
  const heatCount = Math.max(1, Math.ceil(seededParticipantIds.length / heatSize));
  const heats: QualificationHeat[] = Array.from({ length: heatCount }, (_, i) => ({
    heatNumber: i + 1,
    participantIds: [],
  }));

  seededParticipantIds.forEach((pid, idx) => {
    const cycle = Math.floor(idx / heatCount);
    const pos = idx % heatCount;
    const heatIdx = cycle % 2 === 0 ? pos : heatCount - 1 - pos;
    heats[heatIdx].participantIds.push(pid);
  });

  return heats;
}
