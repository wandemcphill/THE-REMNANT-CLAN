import type { WhotRuleset } from '@/lib/games/whot/rulesets/types';

const NOW_ISO = '2026-01-01T00:00:00.000Z';

/**
 * Official TRC WHOT STANDARD ruleset (TRC_WHOT_STANDARD_V1).
 * Approved for ranked, paid-entry, coin matchmaking, and tournament play.
 */
export const TRC_WHOT_STANDARD_V1: WhotRuleset = {
  id: 'TRC_WHOT_STANDARD_V1',
  version: '1.0.0',
  name: 'TRC WHOT Standard',
  description:
    'Official competitive TRC Nigerian Whot ruleset: 6-card hand, Hold On (1), Pick Two (2) with same-card stacking, Pick Three (5) with same-card stacking, Suspension (8), General Market (14), Wild WHOT (20), no cross-stacking.',
  origin: 'official',
  approvedForPaidCompetitive: true,
  createdAtUtc: NOW_ISO,
  updatedAtUtc: NOW_ISO,

  minPlayers: 2,
  maxPlayers: 6,
  startingHandSize: 6,
  totalRounds: 1,
  maxMatchMinutes: 20,
  turnTimerSeconds: 30,
  scoringSystem: 'classic_star_double',
  continueAfterFirstFinisher: false,
  tieBreaker: 'lowest_hand_points',

  matchByShape: true,
  matchByNumber: true,
  allowVoluntaryDrawWithLegalCard: true,

  drawBehavior: 'draw_one',
  drawCount: 1,
  maxDrawUntilPlayable: 8,
  drawResolution: 'draw_and_pass',
  marketExhaustionPolicy: 'reshuffle_discard',

  initialDirection: 'clockwise',
  timeoutAction: 'auto_draw_and_pass',
  timeoutPenaltyCards: 0,
  allowFriendlyPause: true,

  specialCards: {
    holdOn: {
      enabled: true,
      mode: 'play_again',
    },
    pickTwo: {
      enabled: true,
      penaltyCount: 2,
      allowStacking: true,
      maxStackPenalty: 8,
      endTurnAfterDraw: true,
    },
    pickThree: {
      enabled: true,
      penaltyCount: 3,
      allowStacking: true,
      maxStackPenalty: 12,
      endTurnAfterDraw: true,
    },
    suspension: {
      enabled: true,
      playersSuspended: 1,
      grantExtraTurn: false,
    },
    generalMarket: {
      enabled: true,
      drawCount: 1,
      exemptCurrentPlayer: true,
      grantExtraTurn: false,
    },
    whotCard: {
      enabled: true,
      requireShapeDeclaration: true,
      canDefendPenalty: false,
      allowPlayAsLastCard: true,
    },
  },

  penaltyStacking: {
    allowPickTwoStacking: true,
    allowPickThreeStacking: true,
    allowCrossStacking: false,
    maxAccumulatedPenalty: 12,
    sameCardDefenseOnly: true,
    passPenaltyOnDefend: true,
    endTurnAfterPenaltyDraw: true,
  },

  announcements: {
    requireLastCardAnnouncement: true,
    enableTwoCardWarning: true,
    automaticAnnouncement: false,
    missedAnnouncementPenalty: 2,
    allowCorrectionBeforeNextTurn: true,
    phrases: {
      lastCard: 'Last Card!',
      semiLastCard: 'Semi Last Card!',
      checkUp: 'Check Up!',
    },
  },
};

/**
 * Configurable Traditional-Style Household Preset (CLASSIC_WHOT_V1).
 * Represents one popular household style (5-card deal, no Pick Three, no stacking) — editable in Rule Studio.
 */
export const CLASSIC_WHOT_PRESET: WhotRuleset = {
  ...TRC_WHOT_STANDARD_V1,
  id: 'CLASSIC_WHOT_V1',
  version: '1.0.0',
  name: 'Classic Household Whot',
  description:
    'A familiar traditional household configuration (5-card deal, Pick Two non-stacking, Pick Three optional, General Market 14, Hold On 1, Suspension 8). Fully customisable in Rule Studio.',
  origin: 'classic_preset',
  approvedForPaidCompetitive: true,
  startingHandSize: 5,
  specialCards: {
    ...TRC_WHOT_STANDARD_V1.specialCards,
    pickTwo: {
      enabled: true,
      penaltyCount: 2,
      allowStacking: false,
      maxStackPenalty: 2,
      endTurnAfterDraw: true,
    },
    pickThree: {
      enabled: false,
      penaltyCount: 3,
      allowStacking: false,
      maxStackPenalty: 3,
      endTurnAfterDraw: true,
    },
    generalMarket: {
      enabled: true,
      drawCount: 1,
      exemptCurrentPlayer: true,
      grantExtraTurn: true,
    },
  },
  penaltyStacking: {
    allowPickTwoStacking: false,
    allowPickThreeStacking: false,
    allowCrossStacking: false,
    maxAccumulatedPenalty: 2,
    sameCardDefenseOnly: true,
    passPenaltyOnDefend: false,
    endTurnAfterPenaltyDraw: true,
  },
};

/**
 * Fast Lagos Street Tournament Preset (approved competitive blitz format).
 */
export const LAGOS_BLITZ_PRESET: WhotRuleset = {
  ...TRC_WHOT_STANDARD_V1,
  id: 'TRC_LAGOS_BLITZ_V1',
  version: '1.0.0',
  name: 'Lagos Blitz Whot',
  description:
    'High-tempo competitive variant: 5-card starting hand, 15s turn timer, Pick Two & Pick Three stacking enabled, draw-and-play enabled.',
  origin: 'official',
  approvedForPaidCompetitive: true,
  startingHandSize: 5,
  turnTimerSeconds: 15,
  drawResolution: 'draw_and_play',
};

export const BUILTIN_RULESETS: readonly WhotRuleset[] = [
  TRC_WHOT_STANDARD_V1,
  CLASSIC_WHOT_PRESET,
  LAGOS_BLITZ_PRESET,
];

export function cloneRuleset(rs: WhotRuleset): WhotRuleset {
  return JSON.parse(JSON.stringify(rs)) as WhotRuleset;
}

export function createCustomRulesetTemplate(sequenceNumber: number, base: WhotRuleset = TRC_WHOT_STANDARD_V1): WhotRuleset {
  const copy = cloneRuleset(base);
  const seq = String(sequenceNumber).padStart(4, '0');
  const now = new Date().toISOString();
  copy.id = `TRC_CUSTOM_WHOT_${seq}`;
  copy.version = '1.0.0';
  copy.name = `Custom Whot #${sequenceNumber}`;
  copy.description = 'User-designed Whot Arena ruleset.';
  copy.origin = 'custom';
  copy.approvedForPaidCompetitive = false;
  copy.lockedForTournament = false;
  copy.createdAtUtc = now;
  copy.updatedAtUtc = now;
  return copy;
}
