import { CANONICAL_WHOT_DECK } from '@/lib/games/whot/cards/catalogue';
import type { RulesetValidationIssue, RulesetValidationResult, WhotRuleset } from '@/lib/games/whot/rulesets/types';

/**
 * Validates a custom or preset WhotRuleset before saving or launching a match.
 * Rejects executable code payloads, out-of-range settings, conflicting stacking options,
 * and impossible deck exhaustion configurations.
 */
export function validateRuleset(
  ruleset: WhotRuleset,
  runSimulation?: (rs: WhotRuleset) => { completed: boolean; turns: number }
): RulesetValidationResult {
  const issues: RulesetValidationIssue[] = [];

  if (!ruleset.id || !/^[A-Z0-9_-]{3,48}$/i.test(ruleset.id)) {
    issues.push({
      field: 'id',
      severity: 'error',
      message: 'Ruleset ID must be 3–48 alphanumeric, underscore, or hyphen characters.',
    });
  }

  if (!ruleset.name || ruleset.name.trim().length < 2) {
    issues.push({
      field: 'name',
      severity: 'error',
      message: 'Ruleset name must be at least 2 characters long.',
    });
  }

  // Player capacity validation
  if (!Number.isInteger(ruleset.minPlayers) || ruleset.minPlayers < 2 || ruleset.minPlayers > 6) {
    issues.push({
      field: 'minPlayers',
      severity: 'error',
      message: 'Minimum players must be an integer between 2 and 6.',
    });
  }
  if (!Number.isInteger(ruleset.maxPlayers) || ruleset.maxPlayers < 2 || ruleset.maxPlayers > 6) {
    issues.push({
      field: 'maxPlayers',
      severity: 'error',
      message: 'Maximum players must be an integer between 2 and 6.',
    });
  }
  if (ruleset.minPlayers > ruleset.maxPlayers) {
    issues.push({
      field: 'minPlayers',
      severity: 'error',
      message: 'Minimum players cannot exceed maximum players.',
    });
  }

  // Hand size vs canonical 54-card deck capacity (need at least 6 cards left for starter + market)
  if (!Number.isInteger(ruleset.startingHandSize) || ruleset.startingHandSize < 3 || ruleset.startingHandSize > 10) {
    issues.push({
      field: 'startingHandSize',
      severity: 'error',
      message: 'Starting hand size must be between 3 and 10 cards.',
    });
  }
  const maxDealt = ruleset.maxPlayers * ruleset.startingHandSize;
  if (maxDealt > CANONICAL_WHOT_DECK.length - 6) {
    issues.push({
      field: 'startingHandSize',
      severity: 'error',
      message: `Starting hand (${ruleset.startingHandSize}) × max players (${ruleset.maxPlayers}) = ${maxDealt} cards leaves too few cards in the 54-card deck.`,
    });
  }

  // Matching rules sanity check
  if (!ruleset.matchByShape && !ruleset.matchByNumber) {
    issues.push({
      field: 'matchByShape',
      severity: 'error',
      message: 'At least one matching rule (Match by Shape or Match by Number) must be enabled.',
    });
  }

  // Rounds & timers
  if (!Number.isInteger(ruleset.totalRounds) || ruleset.totalRounds < 1 || ruleset.totalRounds > 15) {
    issues.push({
      field: 'totalRounds',
      severity: 'error',
      message: 'Number of rounds must be between 1 and 15.',
    });
  }
  if (ruleset.turnTimerSeconds < 10 || ruleset.turnTimerSeconds > 180) {
    issues.push({
      field: 'turnTimerSeconds',
      severity: 'error',
      message: 'Turn duration must be between 10 and 180 seconds.',
    });
  }

  // Draw configuration
  if (ruleset.drawBehavior === 'draw_n' && (ruleset.drawCount < 1 || ruleset.drawCount > 5)) {
    issues.push({
      field: 'drawCount',
      severity: 'error',
      message: 'Configured draw count must be between 1 and 5 cards.',
    });
  }
  if (
    ruleset.drawBehavior === 'draw_until_playable' &&
    (ruleset.maxDrawUntilPlayable < 2 || ruleset.maxDrawUntilPlayable > 15)
  ) {
    issues.push({
      field: 'maxDrawUntilPlayable',
      severity: 'error',
      message: 'Draw-until-playable cap must be between 2 and 15 cards to prevent infinite draw loops.',
    });
  }

  // Special-card consistency & conflict checks
  const sc = ruleset.specialCards;
  const ps = ruleset.penaltyStacking;

  if (sc.pickTwo.enabled && (sc.pickTwo.penaltyCount < 1 || sc.pickTwo.penaltyCount > 6)) {
    issues.push({
      field: 'specialCards.pickTwo.penaltyCount',
      severity: 'error',
      message: 'Pick Two penalty must be between 1 and 6 cards.',
    });
  }
  if (sc.pickThree.enabled && (sc.pickThree.penaltyCount < 1 || sc.pickThree.penaltyCount > 6)) {
    issues.push({
      field: 'specialCards.pickThree.penaltyCount',
      severity: 'error',
      message: 'Pick Three penalty must be between 1 and 6 cards.',
    });
  }
  if (ps.allowCrossStacking && (!sc.pickTwo.enabled || !sc.pickThree.enabled)) {
    issues.push({
      field: 'penaltyStacking.allowCrossStacking',
      severity: 'error',
      message: 'Cross-stacking requires both Pick Two and Pick Three to be enabled.',
    });
  }
  if (ps.allowPickTwoStacking && !sc.pickTwo.enabled) {
    issues.push({
      field: 'penaltyStacking.allowPickTwoStacking',
      severity: 'error',
      message: 'Pick Two stacking cannot be enabled while Pick Two is disabled.',
    });
  }
  if (ps.allowPickThreeStacking && !sc.pickThree.enabled) {
    issues.push({
      field: 'penaltyStacking.allowPickThreeStacking',
      severity: 'error',
      message: 'Pick Three stacking cannot be enabled while Pick Three is disabled.',
    });
  }
  if (ps.maxAccumulatedPenalty < 2 || ps.maxAccumulatedPenalty > 24) {
    issues.push({
      field: 'penaltyStacking.maxAccumulatedPenalty',
      severity: 'error',
      message: 'Maximum accumulated penalty must be between 2 and 24 cards.',
    });
  }
  if (sc.suspension.enabled && (sc.suspension.playersSuspended < 1 || sc.suspension.playersSuspended > 3)) {
    issues.push({
      field: 'specialCards.suspension.playersSuspended',
      severity: 'error',
      message: 'Suspension count must be between 1 and 3 players.',
    });
  }
  if (sc.generalMarket.enabled && (sc.generalMarket.drawCount < 1 || sc.generalMarket.drawCount > 3)) {
    issues.push({
      field: 'specialCards.generalMarket.drawCount',
      severity: 'error',
      message: 'General Market draw count must be between 1 and 3 cards.',
    });
  }
  if (
    ruleset.announcements.missedAnnouncementPenalty < 0 ||
    ruleset.announcements.missedAnnouncementPenalty > 6
  ) {
    issues.push({
      field: 'announcements.missedAnnouncementPenalty',
      severity: 'error',
      message: 'Missed Last Card announcement penalty must be between 0 and 6 cards.',
    });
  }

  const hasErrors = issues.some((i) => i.severity === 'error');
  let simulationPassed = !hasErrors;
  let simulationTurns = 0;

  if (!hasErrors && runSimulation) {
    const sim = runSimulation(ruleset);
    simulationPassed = sim.completed;
    simulationTurns = sim.turns;
    if (!sim.completed) {
      issues.push({
        field: 'simulation',
        severity: 'error',
        message: 'Validation match failed to reach a valid completion within turn bounds.',
      });
    }
  }

  return {
    valid: !issues.some((i) => i.severity === 'error') && simulationPassed,
    issues,
    simulationPassed,
    simulationTurns,
  };
}

/**
 * Safely parses and sanitises an imported JSON ruleset string.
 * Rejects any embedded script/function fields or malformed structures.
 */
export function parseRulesetJson(rawJson: string): { ruleset?: WhotRuleset; error?: string } {
  if (rawJson.length > 32768) {
    return { error: 'Ruleset JSON exceeds maximum allowed size (32 KB).' };
  }
  if (/\b(function\s*\(|=>|eval\s*\(|new\s+Function|__proto__|constructor)\b/i.test(rawJson)) {
    return { error: 'Executable code or unsafe keys are strictly prohibited in ruleset configurations.' };
  }
  try {
    const parsed = JSON.parse(rawJson) as Partial<WhotRuleset>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { error: 'Invalid ruleset JSON root object.' };
    }
    if (!parsed.id || !parsed.specialCards || !parsed.penaltyStacking || !parsed.announcements) {
      return { error: 'Missing required ruleset sections (id, specialCards, penaltyStacking, announcements).' };
    }
    const candidate = parsed as WhotRuleset;
    const validation = validateRuleset(candidate);
    if (!validation.valid) {
      return {
        error: validation.issues.map((i) => `${i.field}: ${i.message}`).join(' | '),
      };
    }
    return { ruleset: candidate };
  } catch (err) {
    return { error: `Malformed JSON: ${err instanceof Error ? err.message : 'parse error'}` };
  }
}

export function exportRulesetJson(ruleset: WhotRuleset): string {
  return JSON.stringify(ruleset, null, 2);
}

/**
 * Generates a compact demonstration share code (base64url of minified ruleset JSON).
 */
export function encodeRulesetShareCode(ruleset: WhotRuleset): string {
  const payload = JSON.stringify(ruleset);
  if (typeof btoa === 'function') {
    const b64 = btoa(unescape(encodeURIComponent(payload)))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
    return `TRC-RS-${b64.slice(0, 16).toUpperCase()}`;
  }
  return `TRC-RS-${ruleset.id}`;
}
