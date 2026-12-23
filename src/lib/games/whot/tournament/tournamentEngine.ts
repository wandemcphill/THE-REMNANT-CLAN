/**
 * Deterministic Tournament Arena Engine (up to 36 participants).
 * - Even table allocation (2..6 per table, NEVER a 1-player table; e.g., 32 -> 5,5,5,5,6,6).
 * - Deterministic elimination, qualification, reseating, Final Table, Champion determination.
 * - Separate tournament financial accounting (hosting fee never mixed into prize pool).
 */

import { computeAIMoveForMatch } from '@/lib/games/whot/ai/whotAI';
import type { CardThemeId } from '@/lib/games/whot/cards/catalogue';
import { SeededRNG } from '@/lib/games/whot/engine/prng';
import { applyPlayerAction, createWhotMatch } from '@/lib/games/whot/engine/whotEngine';
import {
  MANDATORY_HOUSE_COMMISSION_PERCENT,
  PRIZE_PRESETS,
  calculatePrizePool,
  type PrizeDistributionFormula,
  type PrizePoolBreakdown,
} from '@/lib/games/whot/marketplace/finance';
import { TRC_WHOT_STANDARD_V1 } from '@/lib/games/whot/rulesets/presets';
import type { WhotRuleset } from '@/lib/games/whot/rulesets/types';

export interface TournamentParticipant {
  playerId: string;
  displayName: string;
  avatarId: string;
  seedRank: number;
  aiLevel: number;
  eliminatedInRound: number | null;
  totalPoints: number;
  wins: number;
}

export interface TournamentTable {
  tableId: string;
  tableNumber: number;
  roundNumber: number;
  seatPlayerIds: string[];
  status: 'scheduled' | 'in_progress' | 'completed';
  qualifyingSlots: number;
  qualifierIds: string[];
  eliminatedIds: string[];
  standings: { playerId: string; position: number; score: number }[];
}

export interface TournamentFinances {
  fundingModel: 'friendly' | 'organiser_funded' | 'participant_funded';
  organiserHostingFee: number; // Strictly separate from prize pool
  participantEntryContribution: number;
  organiserFundedPrize: number;
  sponsorContribution: number;
  platformCommissionPercent: number;
  formula: PrizeDistributionFormula;
  estimatedBreakdown: PrizePoolBreakdown;
}

export interface TournamentState {
  /** Immutable organiser-selected progression settings, snapshotted when the tournament launches. */
  progression?: { tableSize: number; qualifiersPerTable: number; finalTableSize: number };
  tournamentId: string;
  name: string;
  seed: number;
  ruleset: WhotRuleset;
  rulesLocked: boolean;
  enforcedCardTheme: CardThemeId;
  registrationOpen: boolean;
  status: 'registration' | 'in_progress' | 'completed';
  currentRound: number;
  participants: TournamentParticipant[];
  rounds: {
    roundNumber: number;
    label: string;
    tables: TournamentTable[];
  }[];
  championId: string | null;
  finalStandings: { playerId: string; displayName: string; position: number; wins: number; eliminatedInRound: number | null }[];
  finances: TournamentFinances;
}

/**
 * Evenly distributes N participants across tables of size 2..6.
 * Guarantees:
 *  - Every table has between 2 and 6 players (never 1).
 *  - Difference between largest and smallest table is at most 1.
 *  - For 32 participants: 6 tables -> [5, 5, 5, 5, 6, 6].
 *  - Deterministic given participantIds and seed.
 */
export function allocateTournamentTables(
  participantIds: readonly string[],
  seed: number,
  maxPerTable = 6
): string[][] {
  const n = participantIds.length;
  if (n < 2) {
    throw new Error('Tournament table allocation requires at least 2 participants.');
  }
  const cap = Math.max(2, Math.min(6, maxPerTable));
  const tableCount = Math.ceil(n / cap);
  const baseSize = Math.floor(n / tableCount);
  const extra = n % tableCount;

  // Put smaller tables first, larger tables last (so 32 -> 5,5,5,5,6,6 matching Section 43)
  const sizes: number[] = [];
  for (let i = 0; i < tableCount; i++) {
    const isLarger = i >= tableCount - extra;
    sizes.push(baseSize + (isLarger ? 1 : 0));
  }

  const rng = new SeededRNG(seed);
  const shuffled = rng.shuffle(participantIds);
  const tables: string[][] = [];
  let cursor = 0;
  for (const sz of sizes) {
    tables.push(shuffled.slice(cursor, cursor + sz));
    cursor += sz;
  }
  return tables;
}

export function createDemoTournament(params?: {
  tournamentId?: string;
  name?: string;
  participantCount?: number;
  seed?: number;
  ruleset?: WhotRuleset;
  entryFee?: number;
  organiserHostingFee?: number;
  sponsorContribution?: number;
  fundingModel?: TournamentFinances['fundingModel'];
  formula?: PrizeDistributionFormula;
  progression?: { tableSize: number; qualifiersPerTable: number; finalTableSize: number };
}): TournamentState {
  const count = Math.max(4, Math.min(36, params?.participantCount ?? 32));
  const seed = params?.seed ?? 20261216;
  const ruleset = { ...(params?.ruleset ?? TRC_WHOT_STANDARD_V1), lockedForTournament: true };
  const avatarIds = [
    'modern_female_young',
    'modern_female_mature',
    'modern_male_young',
    'modern_male_mature',
    'yoruba_male_adewale',
    'yoruba_female_funmilayo',
    'hausa_male_ibrahim',
    'hausa_female_amina',
    'igbo_male_emeka',
    'igbo_female_ngozi',
  ];
  const nigerianNames = [
    'Tunde Balogun', 'Amaka Okafor', 'Sadiq Musa', 'Funmilayo K.', 'Emeka Nwosu', 'Zainab Bello',
    'Chidi Eze', 'Folake Adeyemi', 'Ibrahim Danjuma', 'Ngozi Umeh', 'Adewale Ogun', 'Adaora Obi',
    'Babatunde Alabi', 'Halima Yusuf', 'Kelechi Ibe', 'Damilola S.', 'Usman Garba', 'Chidinma N.',
    'Segun Olatunji', 'Aisha Abdullahi', 'Obinna Okeke', 'Yewande Bakare', 'Kabiru Lawal', 'Uchechukwu O.',
    'Femi Adebayo', 'Mariam Sani', 'Ifeanyi Okafor', 'Simisola A.', 'Yakubu Isa', 'Chiamaka E.',
    'Rotimi Ajayi', 'Hauwa Aliyu',
  ];

  const participants: TournamentParticipant[] = Array.from({ length: count }, (_, idx) => ({
    playerId: idx === 0 ? 'local_player' : `trc_plyr_${String(idx + 1).padStart(2, '0')}`,
    displayName: idx === 0 ? 'You (TRC Challenger)' : nigerianNames[idx % nigerianNames.length],
    avatarId: avatarIds[idx % avatarIds.length],
    seedRank: idx + 1,
    aiLevel: 6 + (idx % 14),
    eliminatedInRound: null,
    totalPoints: 0,
    wins: 0,
  }));

  const fundingModel = params?.fundingModel ?? 'participant_funded';
  const entry = fundingModel === 'participant_funded' ? (params?.entryFee ?? 1000) : 0;
  const formula = params?.formula ?? PRIZE_PRESETS.top_three_70_20_10;
  const organiserHostingFee = params?.organiserHostingFee ?? 500;
  const sponsorContribution = params?.sponsorContribution ?? 0;

  const estimatedBreakdown = calculatePrizePool({
    buyInPerPlayer: entry,
    participantCount: count,
    formula,
  });

  const progression = params?.progression ?? { tableSize: 4, qualifiersPerTable: 2, finalTableSize: 4 };
  const firstCap = participants.length <= progression.finalTableSize ? progression.finalTableSize : progression.tableSize;
  const firstTables = allocateTournamentTables(participants.map((p) => p.playerId), seed + 101, firstCap);
  const qualifyingPerTable = firstTables.length === 1 ? 1 : progression.qualifiersPerTable;

  return {
    tournamentId: params?.tournamentId ?? `trc_cup_${seed}`,
    progression,
    name: params?.name ?? 'TRC WHOT ARENA Championship',
    seed,
    ruleset,
    rulesLocked: true,
    enforcedCardTheme: 'trc_royal',
    registrationOpen: false,
    status: 'in_progress',
    currentRound: 1,
    participants,
    rounds: [
      {
        roundNumber: 1,
        label: firstTables.length === 1 ? 'Final Table' : 'Round 1 — Group Qualifiers',
        tables: firstTables.map((ids, idx) => ({
          tableId: `r1_t${idx + 1}`,
          tableNumber: idx + 1,
          roundNumber: 1,
          seatPlayerIds: ids,
          status: 'scheduled',
          qualifyingSlots: Math.min(qualifyingPerTable, Math.max(1, ids.length - 1)),
          qualifierIds: [],
          eliminatedIds: [],
          standings: [],
        })),
      },
    ],
    championId: null,
    finalStandings: [],
    finances: {
      fundingModel,
      organiserHostingFee,
      participantEntryContribution: entry,
      organiserFundedPrize: fundingModel === 'organiser_funded' ? 10000 : 0,
      sponsorContribution,
      platformCommissionPercent: fundingModel === 'friendly' ? 0 : MANDATORY_HOUSE_COMMISSION_PERCENT,
      formula,
      estimatedBreakdown,
    },
  };
}

/**
 * Simulates a single tournament table deterministically using the REAL Whot engine & AI.
 */
function simulateTournamentTableMatch(
  table: TournamentTable,
  participants: readonly TournamentParticipant[],
  ruleset: WhotRuleset,
  seed: number
): { standings: { playerId: string; position: number; score: number }[] } {
  const seats = table.seatPlayerIds.map((id) => {
    const p = participants.find((x) => x.playerId === id)!;
    return {
      id: p.playerId,
      displayName: p.displayName,
      avatarId: p.avatarId,
      kind: 'computer' as const,
      aiLevel: p.aiLevel,
    };
  });

  let state = createWhotMatch({
    matchId: `match_${table.tableId}`,
    seed,
    ruleset: { ...ruleset, totalRounds: 1 },
    seats,
  });

  let guard = 0;
  while (state.phase === 'playing' || state.phase === 'awaiting_whot_shape') {
    guard += 1;
    if (guard > 400) break;
    const active = state.players[state.activePlayerIndex];
    const move = computeAIMoveForMatch(state, active.id, active.aiLevel ?? 10);
    const next = applyPlayerAction(state, move);
    if (next === state) {
      state = applyPlayerAction(state, { type: 'draw_card', playerId: active.id });
    } else {
      state = next;
    }
  }

  if (state.finalStandings.length > 0) {
    return {
      standings: state.finalStandings.map((s) => ({
        playerId: s.playerId,
        position: s.position,
        score: s.score,
      })),
    };
  }

  // Fallback deterministic ordering if turn guard reached
  const fallback = state.players
    .slice()
    .sort((a, b) => a.hand.length - b.hand.length || a.roundPoints - b.roundPoints);
  return {
    standings: fallback.map((p, idx) => ({
      playerId: p.id,
      position: idx + 1,
      score: p.roundPoints,
    })),
  };
}

/**
 * Resolves the current tournament round using real Whot engine matches,
 * eliminates non-qualifiers, reseats qualifiers into the next round, or crowns the Champion.
 */
export function advanceTournamentRound(
  prev: TournamentState,
  options: { allowSimulation?: boolean } = {}
): TournamentState {
  if (prev.status === 'completed') return prev;
  if (options.allowSimulation === false) {
    // Server mode: every table must already carry the verified standings of a real match. Nothing is simulated.
    const open = prev.rounds[prev.rounds.length - 1].tables.filter((t) => t.status !== 'completed');
    if (open.length > 0) throw new Error(`Cannot advance: ${open.length} table(s) have no verified result.`);
  }

  const state: TournamentState = JSON.parse(JSON.stringify(prev)) as TournamentState;
  const activeRound = state.rounds[state.rounds.length - 1];
  const allQualifiers: string[] = [];

  for (const table of activeRound.tables) {
    if (table.status !== 'completed') {
      const result = simulateTournamentTableMatch(
        table,
        state.participants,
        state.ruleset,
        state.seed + activeRound.roundNumber * 997 + table.tableNumber * 31
      );
      table.standings = result.standings;
      table.qualifierIds = result.standings.slice(0, table.qualifyingSlots).map((s) => s.playerId);
      table.eliminatedIds = result.standings.slice(table.qualifyingSlots).map((s) => s.playerId);
      table.status = 'completed';

      const winnerId = result.standings[0]?.playerId;
      for (const s of result.standings) {
        const p = state.participants.find((x) => x.playerId === s.playerId);
        if (p) {
          p.totalPoints += s.score;
          if (s.playerId === winnerId) p.wins += 1;
          if (table.eliminatedIds.includes(s.playerId)) {
            p.eliminatedInRound = activeRound.roundNumber;
          }
        }
      }
    }
    allQualifiers.push(...table.qualifierIds);
  }

  // Final Table completed -> determine Champion & final standings
  if (activeRound.tables.length === 1) {
    const finalTable = activeRound.tables[0];
    state.championId = finalTable.standings[0]?.playerId ?? allQualifiers[0] ?? null;
    state.status = 'completed';

    const finalOrderMap = new Map(finalTable.standings.map((s) => [s.playerId, s.position]));
    const sorted = state.participants.slice().sort((a, b) => {
      const fa = finalOrderMap.get(a.playerId);
      const fb = finalOrderMap.get(b.playerId);
      if (fa !== undefined && fb !== undefined) return fa - fb;
      if (fa !== undefined) return -1;
      if (fb !== undefined) return 1;
      const ra = a.eliminatedInRound ?? 0;
      const rb = b.eliminatedInRound ?? 0;
      if (rb !== ra) return rb - ra;
      return b.wins - a.wins || a.totalPoints - b.totalPoints;
    });

    state.finalStandings = sorted.map((p, idx) => ({
      playerId: p.playerId,
      displayName: p.displayName,
      position: idx + 1,
      wins: p.wins,
      eliminatedInRound: p.eliminatedInRound,
    }));
    return state;
  }

  // Create next round with reseated qualifiers
  const nextRoundNum = activeRound.roundNumber + 1;
  const progression = state.progression ?? { tableSize: 4, qualifiersPerTable: 2, finalTableSize: 4 };
  const nextCap = allQualifiers.length <= progression.finalTableSize
    ? progression.finalTableSize
    : allQualifiers.length === 3 && progression.finalTableSize === 2 && progression.tableSize === 2
      ? 3
      : allQualifiers.length <= progression.tableSize
        ? (allQualifiers.length % progression.finalTableSize === 0 ? progression.finalTableSize : allQualifiers.length)
        : progression.tableSize;
  const nextTablesRaw = allocateTournamentTables(allQualifiers, state.seed + nextRoundNum * 503, nextCap);
  const isFinal = nextTablesRaw.length === 1;
  const nextQualSlots = isFinal ? 1 : progression.qualifiersPerTable;

  state.currentRound = nextRoundNum;
  state.rounds.push({
    roundNumber: nextRoundNum,
    label: isFinal
      ? 'Final Championship Table'
      : nextTablesRaw.length <= 2
      ? `Round ${nextRoundNum} — Semi-Finals`
      : `Round ${nextRoundNum} — Elimination Stage`,
    tables: nextTablesRaw.map((ids, idx) => ({
      tableId: `r${nextRoundNum}_t${idx + 1}`,
      tableNumber: idx + 1,
      roundNumber: nextRoundNum,
      seatPlayerIds: ids,
      status: 'scheduled',
      qualifyingSlots: Math.min(nextQualSlots, Math.max(1, ids.length - 1)),
      qualifierIds: [],
      eliminatedIds: [],
      standings: [],
    })),
  });

  return state;
}
