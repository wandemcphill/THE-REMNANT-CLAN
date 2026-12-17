/**
 * Structured, executable Whot Ruleset schema.
 * Strictly declarative — never permits arbitrary JS or code strings.
 */

export type TurnDirection = 'clockwise' | 'anticlockwise';
export type DrawBehavior = 'draw_one' | 'draw_n' | 'draw_until_playable';
export type DrawResolution = 'draw_and_pass' | 'draw_and_play';
export type ScoringSystem = 'classic_star_double' | 'face_value' | 'wins_only';
export type HoldOnMode = 'play_again' | 'skip_next' | 'disabled';
export type MarketExhaustionPolicy = 'reshuffle_discard' | 'end_round_lowest_points';
export type TimeoutAction = 'auto_draw_and_pass' | 'auto_play_first_legal' | 'pass_with_penalty';
export type RulesetOrigin = 'official' | 'classic_preset' | 'custom';

export interface SpecialCardRuleConfig {
  holdOn: {
    enabled: boolean;
    mode: HoldOnMode;
  };
  pickTwo: {
    enabled: boolean;
    penaltyCount: number;
    allowStacking: boolean;
    maxStackPenalty: number;
    endTurnAfterDraw: boolean;
  };
  pickThree: {
    enabled: boolean;
    penaltyCount: number;
    allowStacking: boolean;
    maxStackPenalty: number;
    endTurnAfterDraw: boolean;
  };
  suspension: {
    enabled: boolean;
    playersSuspended: number;
    grantExtraTurn: boolean;
  };
  generalMarket: {
    enabled: boolean;
    drawCount: number;
    exemptCurrentPlayer: boolean;
    grantExtraTurn: boolean;
  };
  whotCard: {
    enabled: boolean;
    requireShapeDeclaration: boolean;
    canDefendPenalty: boolean;
    allowPlayAsLastCard: boolean;
  };
}

export interface PenaltyStackingConfig {
  allowPickTwoStacking: boolean;
  allowPickThreeStacking: boolean;
  allowCrossStacking: boolean;
  maxAccumulatedPenalty: number;
  sameCardDefenseOnly: boolean;
  passPenaltyOnDefend: boolean;
  endTurnAfterPenaltyDraw: boolean;
}

export interface AnnouncementRuleConfig {
  requireLastCardAnnouncement: boolean;
  enableTwoCardWarning: boolean;
  automaticAnnouncement: boolean;
  missedAnnouncementPenalty: number;
  allowCorrectionBeforeNextTurn: boolean;
  phrases: {
    lastCard: string;
    semiLastCard: string;
    checkUp: string;
  };
}

export interface WhotRuleset {
  id: string;
  version: string;
  name: string;
  description: string;
  origin: RulesetOrigin;
  approvedForPaidCompetitive: boolean;
  lockedForTournament?: boolean;
  createdAtUtc: string;
  updatedAtUtc: string;

  // Player & Match settings
  minPlayers: number;
  maxPlayers: number;
  startingHandSize: number;
  totalRounds: number;
  maxMatchMinutes: number;
  turnTimerSeconds: number;
  scoringSystem: ScoringSystem;
  continueAfterFirstFinisher: boolean;
  tieBreaker: 'lowest_hand_points' | 'fewest_cards' | 'sudden_death_round';

  // Card matching rules
  matchByShape: boolean;
  matchByNumber: boolean;
  allowVoluntaryDrawWithLegalCard: boolean;

  // Draw & market rules
  drawBehavior: DrawBehavior;
  drawCount: number;
  maxDrawUntilPlayable: number;
  drawResolution: DrawResolution;
  marketExhaustionPolicy: MarketExhaustionPolicy;

  // Turn rules
  initialDirection: TurnDirection;
  timeoutAction: TimeoutAction;
  timeoutPenaltyCards: number;
  allowFriendlyPause: boolean;

  // Special cards & stacking
  specialCards: SpecialCardRuleConfig;
  penaltyStacking: PenaltyStackingConfig;

  // Announcements
  announcements: AnnouncementRuleConfig;
}

export interface RulesetValidationIssue {
  field: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface RulesetValidationResult {
  valid: boolean;
  issues: RulesetValidationIssue[];
  simulationPassed: boolean;
  simulationTurns: number;
}
