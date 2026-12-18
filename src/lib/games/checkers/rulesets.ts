import type { CheckersRulesetConfig, CheckersRulesetId } from './types';

export const ENGLISH_AMERICAN_RULESET: CheckersRulesetConfig = {
  id: 'english_american',
  name: 'English / American Checkers',
  shortLabel: '8×8 English Checkers',
  description:
    '8×8 board, 12 pieces per side. Forward-only man captures, mandatory jumps, 1-square king moves, immediate promotion on back rank.',
  boardSize: 8,
  piecesPerPlayer: 12,
  menCaptureBackward: false,
  flyingKings: false,
  mandatoryCapture: true,
  mandatoryMaxCapture: false,
  promoteOnlyOnStop: false,
  enabled: true,
};

export const INTERNATIONAL_DRAUGHTS_RULESET: CheckersRulesetConfig = {
  id: 'international_draughts',
  name: 'International Draughts (10×10)',
  shortLabel: '10×10 International',
  description:
    '10×10 board, 20 pieces per side. Men capture forward and backward, flying long-range kings, and mandatory maximum-capture law.',
  boardSize: 10,
  piecesPerPlayer: 20,
  menCaptureBackward: true,
  flyingKings: true,
  mandatoryCapture: true,
  mandatoryMaxCapture: true,
  promoteOnlyOnStop: true,
  enabled: true,
};

/**
 * Extensible Ruleset Registry
 * Structured so a TRC administrator can activate or customize an additional
 * Nigerian house-rules Draughts profile once local tournament rules are confirmed.
 */
const rulesetRegistry = new Map<CheckersRulesetId, CheckersRulesetConfig>([
  [ENGLISH_AMERICAN_RULESET.id, ENGLISH_AMERICAN_RULESET],
  [INTERNATIONAL_DRAUGHTS_RULESET.id, INTERNATIONAL_DRAUGHTS_RULESET],
]);

export function registerCustomCheckersRuleset(config: CheckersRulesetConfig): void {
  rulesetRegistry.set(config.id, { ...config, isAdminConfigurableProfile: true });
}

export function getCheckersRuleset(id: CheckersRulesetId): CheckersRulesetConfig {
  return rulesetRegistry.get(id) ?? ENGLISH_AMERICAN_RULESET;
}

export function listEnabledCheckersRulesets(): CheckersRulesetConfig[] {
  return Array.from(rulesetRegistry.values()).filter((r) => r.enabled);
}
