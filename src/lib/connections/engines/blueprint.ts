/**
 * Blueprint scoring. Order (enforced by callers in services/blueprint.ts, in this exact sequence):
 *   1 ownership/config  2 candidate set  3 adult  4 pillar  5 intention  6 visibility  7 blocks
 *   8 MUST HAVE  9 disclosed preferences  10 weighted fit  11 threshold  12 rank  13 paginate
 * Steps 3-7 are isolateCandidate (isCandidateEligible); this module implements 8-11.
 */
import { evaluateCriteria, hasCriteria, type CriteriaContext } from "./criteria";
import { BLUEPRINT_DISCLAIMER, type BlueprintCriteria, type BlueprintScore, type ConnectionsConfig, type CriterionEvaluation, type MemberFacts, type Priority } from "../types";

export function weightOf(priority: Priority, cfg: ConnectionsConfig["blueprint"]): number {
  return priority === "must_have" ? cfg.mustHaveWeight : priority === "important" ? cfg.importantWeight : cfg.flexibleWeight;
}

/**
 * MUST HAVE is a hard exclusion and is NEVER overridden by the score:
 *   - disclosed and conflicting  -> excluded
 *   - undisclosed                -> excluded (cannot be confirmed)
 * Weighted fit counts only matched criteria in the numerator; undisclosed criteria stay in the denominator so they
 * are never silently rewarded. "not_applicable" criteria leave both sides.
 */
export function scoreBlueprint(
  criteria: BlueprintCriteria,
  threshold: number,
  cand: MemberFacts,
  ctx: CriteriaContext,
  cfg: ConnectionsConfig["blueprint"],
): BlueprintScore {
  const breakdown: CriterionEvaluation[] = evaluateCriteria(criteria, cand, ctx);
  const applicable = breakdown.filter((b) => b.outcome !== "not_applicable");
  const failedMustHave = applicable.filter((b) => b.priority === "must_have" && b.outcome !== "matched").map((b) => b.label);
  const mustHavePassed = failedMustHave.length === 0;

  let num = 0;
  let den = 0;
  for (const b of applicable) {
    const w = weightOf(b.priority, cfg);
    den += w;
    if (b.outcome === "matched") num += w;
  }
  const fit = den === 0 ? 0 : Math.round((num / den) * 100);
  const matchedCount = applicable.filter((b) => b.outcome === "matched").length;
  const assessableCount = applicable.filter((b) => b.outcome === "matched" || b.outcome === "not_matched").length;
  const undisclosed = applicable.filter((b) => b.outcome === "undisclosed").map((b) => b.label);
  const meetsThreshold = hasCriteria(criteria) && den > 0 && fit >= threshold;

  let explanation: string;
  if (!mustHavePassed) explanation = "A MUST HAVE requirement is not confirmed, so this member does not qualify regardless of other matches.";
  else if (!meetsThreshold) explanation = `Matches ${matchedCount} of ${applicable.length} preferences; below your ${threshold}% threshold.`;
  else explanation = `Matches ${matchedCount} of ${applicable.length} preferences, including every MUST HAVE.`;
  if (undisclosed.length > 0) explanation += ` ${undisclosed.length} preference${undisclosed.length === 1 ? " is" : "s are"} not disclosed and not counted as matches.`;

  return {
    fit, matchedCount, assessableCount, mustHavePassed, failedMustHave, undisclosed, meetsThreshold,
    breakdown, explanation, disclaimer: BLUEPRINT_DISCLAIMER,
  };
}

/** Candidate-selection keys persisted on the blueprint row (indexed) so the worker never scans every Blueprint. */
export function selectionKeys(criteria: BlueprintCriteria): { keyCountry: string | null; keyGenders: string[] } {
  const country = criteria.country;
  const genders = criteria.genders;
  // Only MUST HAVE country/gender can narrow the candidate set safely; softer criteria must still be evaluated.
  return {
    keyCountry: country && country.priority === "must_have" && country.values.length === 1 ? country.values[0].toUpperCase() : null,
    keyGenders: genders && genders.priority === "must_have" ? [...genders.values] : [],
  };
}

/** A candidate "material" version: changes only when an attribute that can alter eligibility or fit changes. */
export function materialVersion(m: MemberFacts): string {
  const p = m.profile;
  const parts = [
    m.age >= 18 ? "adult" : "minor", p.status, p.gender, p.countryCode, p.stateRegion, p.city, p.locality, p.latCell, p.lngCell,
    [...p.enabledPillars].sort().join(","), p.visLove, p.visFriends, p.visNikah, [...p.romanticIntentions].sort().join(","),
    [...p.friendshipCategories].sort().join(","), [...p.interests].sort().join(","), [...p.languages].sort().join(","),
    JSON.stringify(p.attributes, Object.keys(p.attributes).sort()), JSON.stringify(p.nikah, Object.keys(p.nikah).sort()),
    m.verified ? "v" : "u", m.discloseReligion ? m.religion : "", m.discloseReligion ? m.denomination : "", m.discloseEthnicity ? m.ethnicity : "",
  ];
  let h = 5381;
  const s = parts.join("|");
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36) + s.length.toString(36);
}
