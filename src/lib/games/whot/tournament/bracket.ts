/**
 * Server-side tournament construction from REAL registered players (no AI, no demo names).
 * Round advancement itself is `advanceTournamentRound(state, { allowSimulation: false })`.
 */
import type { CardThemeId } from '@/lib/games/whot/cards/catalogue';
import {
  MANDATORY_HOUSE_COMMISSION_PERCENT,
  calculatePrizePool,
  type PrizeDistributionFormula,
} from '@/lib/games/whot/marketplace/finance';
import type { WhotRuleset } from '@/lib/games/whot/rulesets/types';
import {
  allocateTournamentTables,
  type TournamentParticipant,
  type TournamentState,
} from '@/lib/games/whot/tournament/tournamentEngine';

export interface BracketEntrant {
  userId: string;
  displayName: string;
  avatarId: string;
  slot: number;
}

export function qualifyingSlotsFor(tableCount: number, tableSize: number): number {
  const per = tableCount === 1 ? 1 : tableSize <= 3 ? 1 : 2;
  return Math.min(per, Math.max(1, tableSize - 1));
}

export function buildTournamentState(params: {
  tournamentId: string;
  name: string;
  seed: number;
  ruleset: WhotRuleset;
  cardTheme?: CardThemeId;
  entrants: readonly BracketEntrant[];
  entryFee: number;
  formula: PrizeDistributionFormula;
  progression?: { tableSize: number; qualifiersPerTable: number; finalTableSize: number };
}): TournamentState {
  if (params.entrants.length < 4) throw new Error('A tournament needs at least 4 players.');
  const participants: TournamentParticipant[] = params.entrants
    .slice()
    .sort((a, b) => a.slot - b.slot)
    .map((e, i) => ({
      playerId: e.userId,
      displayName: e.displayName,
      avatarId: e.avatarId,
      seedRank: i + 1,
      aiLevel: 0,
      eliminatedInRound: null,
      totalPoints: 0,
      wins: 0,
    }));
  const progression = params.progression ?? { tableSize: 4, qualifiersPerTable: 2, finalTableSize: 4 };
  if (![2, 3, 4, 5, 6].includes(progression.tableSize) || ![2, 3, 4, 5, 6].includes(progression.finalTableSize) || !Number.isInteger(progression.qualifiersPerTable) || progression.qualifiersPerTable < 1 || progression.qualifiersPerTable >= progression.tableSize) throw new Error('Invalid tournament progression settings.');
  const firstCap = participants.length <= progression.finalTableSize
    ? progression.finalTableSize
    : participants.length <= progression.tableSize
      ? (participants.length % progression.finalTableSize === 0 ? progression.finalTableSize : participants.length)
      : progression.tableSize;
  const tables = allocateTournamentTables(participants.map((p) => p.playerId), params.seed + 101, firstCap);
  const breakdown = calculatePrizePool({
    buyInPerPlayer: params.entryFee,
    participantCount: participants.length,
    formula: params.formula,
  });
  return {
    tournamentId: params.tournamentId,
    progression,
    name: params.name,
    seed: params.seed,
    ruleset: { ...params.ruleset, lockedForTournament: true },
    rulesLocked: true,
    enforcedCardTheme: params.cardTheme ?? 'classic_nigerian',
    registrationOpen: false,
    status: 'in_progress',
    currentRound: 1,
    participants,
    rounds: [
      {
        roundNumber: 1,
        label: tables.length === 1 ? 'Final Table' : 'Round 1 — Group Qualifiers',
        tables: tables.map((ids, idx) => ({
          tableId: `r1_t${idx + 1}`,
          tableNumber: idx + 1,
          roundNumber: 1,
          seatPlayerIds: ids,
          status: 'scheduled',
          qualifyingSlots: tables.length === 1 ? 1 : Math.min(progression.qualifiersPerTable, ids.length - 1),
          qualifierIds: [],
          eliminatedIds: [],
          standings: [],
        })),
      },
    ],
    championId: null,
    finalStandings: [],
    finances: {
      fundingModel: params.entryFee > 0 ? 'participant_funded' : 'friendly',
      organiserHostingFee: 0,
      participantEntryContribution: params.entryFee,
      organiserFundedPrize: 0,
      sponsorContribution: 0,
      platformCommissionPercent: params.entryFee > 0 ? MANDATORY_HOUSE_COMMISSION_PERCENT : 0,
      formula: params.formula,
      estimatedBreakdown: breakdown,
    },
  };
}
