/**
 * Criteria evaluation shared by advanced search and TRC Blueprint.
 *   matched        candidate disclosed a value and it satisfies the criterion
 *   not_matched    candidate disclosed a value and it conflicts
 *   undisclosed    candidate has not disclosed (or has not consented to share) the attribute — NEVER a match
 *   not_applicable criterion does not apply to this pillar
 * Sensitive attributes (religion, ethnicity) are only ever readable when the candidate consented to disclose them.
 */
import type { BlueprintCriteria, CriterionEvaluation, CriterionKey, CriterionOutcome, MemberFacts, Pillar, Priority } from "../types";

export interface CriteriaContext {
  pillar: Pillar;
  /** Distance between viewer and candidate (km) from stored cells, or null when unknown. */
  distanceKm: number | null;
}

const eq = (a: unknown, b: unknown) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
const inList = (v: unknown, list: readonly string[]) => list.some((x) => eq(x, v));
const overlap = (a: readonly string[], b: readonly string[]) => a.some((x) => b.some((y) => eq(x, y)));
const blank = (v: unknown) => v == null || v === "" || (Array.isArray(v) && v.length === 0);

export const CRITERION_LABELS: Record<CriterionKey, string> = {
  age: "Age range", genders: "Gender", subCategories: "Intention / category", languages: "Languages", nationality: "Nationality",
  country: "Country", stateRegion: "State / region", city: "City / LGA", locality: "Neighbourhood", radiusKm: "Distance",
  relocation: "Relocation", longDistance: "Long distance", religion: "Religion", denomination: "Denomination / tradition",
  ethnicity: "Ethnicity", educationLevel: "Education", industry: "Occupation / industry", heightCm: "Height",
  complexion: "Complexion", bodyBuild: "Body build", hairstyle: "Hairstyle", tattoos: "Tattoos", piercings: "Piercings",
  maritalStatus: "Marital status", wantsChildren: "Wants children", openToPartnerWithChildren: "Open to partner with children",
  smoking: "Smoking", drinking: "Drinking", interests: "Shared interests", verifiedOnly: "Verified member",
  nikahPracticeLevel: "Nikah: practice level", nikahMarriageTimeline: "Nikah: marriage timeline", waliPreferred: "Nikah: Wali involvement",
};

const NIKAH_ONLY: ReadonlySet<CriterionKey> = new Set<CriterionKey>(["nikahPracticeLevel", "nikahMarriageTimeline", "waliPreferred"]);

type Val = { disclosed: boolean; value: unknown };
const dis = (value: unknown): Val => ({ disclosed: !blank(value), value });

function attributeOf(key: CriterionKey, m: MemberFacts, ctx: CriteriaContext): Val {
  const p = m.profile;
  const a = p.attributes;
  switch (key) {
    case "age": return dis(m.age);
    case "genders": return dis(p.gender);
    case "subCategories":
      return dis(ctx.pillar === "friends" ? p.friendshipCategories : ctx.pillar === "nikah" ? ["nikah", ...p.romanticIntentions] : p.romanticIntentions);
    case "languages": return dis(p.languages);
    case "nationality": return dis(a.nationality);
    case "country": return dis(p.countryCode);
    case "stateRegion": return dis(p.stateRegion);
    case "city": return dis(p.city);
    case "locality": return dis(p.locality);
    case "radiusKm": return dis(ctx.distanceKm);
    case "relocation": return dis(a.relocation);
    case "longDistance": return dis(a.longDistance);
    case "religion": return m.discloseReligion ? dis(m.religion) : { disclosed: false, value: null };
    case "denomination": return m.discloseReligion ? dis(m.denomination) : { disclosed: false, value: null };
    case "ethnicity": return m.discloseEthnicity ? dis(m.ethnicity) : { disclosed: false, value: null };
    case "educationLevel": return dis(a.educationLevel);
    case "industry": return dis(a.industry ?? a.occupation);
    case "heightCm": return dis(a.heightCm);
    case "complexion": return dis(a.complexion);
    case "bodyBuild": return dis(a.bodyBuild);
    case "hairstyle": return dis(a.hairstyle);
    case "tattoos": return dis(a.tattoos);
    case "piercings": return dis(a.piercings);
    case "maritalStatus": return dis(a.maritalStatus);
    case "wantsChildren": return dis(a.wantsChildren);
    case "openToPartnerWithChildren": return dis(a.openToPartnerWithChildren);
    case "smoking": return dis(a.smoking);
    case "drinking": return dis(a.drinking);
    case "interests": return dis(p.interests);
    case "verifiedOnly": return { disclosed: true, value: m.verified };
    case "nikahPracticeLevel": return dis(p.nikah.practiceLevel);
    case "nikahMarriageTimeline": return dis(p.nikah.marriageTimeline);
    case "waliPreferred": return p.nikah.waliEnabled == null ? { disclosed: false, value: null } : { disclosed: true, value: p.nikah.waliEnabled };
  }
}

type Crit = BlueprintCriteria[CriterionKey];

function judge(key: CriterionKey, crit: NonNullable<Crit>, v: Val): CriterionOutcome {
  if (!v.disclosed) return "undisclosed";
  const c = crit as Record<string, unknown>;
  const val = v.value;
  if ("min" in c && "max" in c) {
    const n = Number(val);
    return Number.isFinite(n) && n >= Number(c.min) && n <= Number(c.max) ? "matched" : "not_matched";
  }
  if (key === "radiusKm") return Number(val) <= Number(c.value) ? "matched" : "not_matched";
  if (key === "verifiedOnly" || key === "waliPreferred") {
    if (c.value === false) return "matched"; // "verified only = off" never excludes anybody
    return val === true ? "matched" : "not_matched";
  }
  const wanted = (c.values as string[] | undefined) ?? [];
  if (wanted.length === 0) return "matched";
  if (Array.isArray(val)) return overlap(val as string[], wanted) ? "matched" : "not_matched";
  return inList(val, wanted) ? "matched" : "not_matched";
}

export function evaluateCriteria(criteria: BlueprintCriteria, cand: MemberFacts, ctx: CriteriaContext): CriterionEvaluation[] {
  const out: CriterionEvaluation[] = [];
  for (const key of Object.keys(criteria) as CriterionKey[]) {
    const crit = criteria[key];
    if (!crit) continue;
    const priority = (crit as { priority: Priority }).priority;
    if (NIKAH_ONLY.has(key) && ctx.pillar !== "nikah") {
      out.push({ key, label: CRITERION_LABELS[key], priority, outcome: "not_applicable" });
      continue;
    }
    out.push({ key, label: CRITERION_LABELS[key], priority, outcome: judge(key, crit as NonNullable<Crit>, attributeOf(key, cand, ctx)) });
  }
  return out;
}

/** True when the criteria object has at least one applicable criterion. */
export const hasCriteria = (c: BlueprintCriteria) => Object.values(c).some(Boolean);

const PRIORITIES: readonly Priority[] = ["must_have", "important", "flexible"];
const SAFE_KEYS = new Set<string>(Object.keys(CRITERION_LABELS));

/** Strict validation of untrusted criteria JSON from the client. Unknown keys and malformed values are rejected. */
export function sanitiseCriteria(input: unknown): { ok: true; criteria: BlueprintCriteria } | { ok: false; error: string } {
  if (input == null || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "criteria must be an object" };
  const out: Record<string, unknown> = {};
  for (const [key, raw] of Object.entries(input as Record<string, unknown>)) {
    if (!SAFE_KEYS.has(key)) return { ok: false, error: `Unknown criterion: ${key}` };
    if (raw == null) continue;
    if (typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: `Invalid criterion: ${key}` };
    const r = raw as Record<string, unknown>;
    if (!PRIORITIES.includes(r.priority as Priority)) return { ok: false, error: `Invalid priority for ${key}` };
    const entry: Record<string, unknown> = { priority: r.priority };
    if ("min" in r || "max" in r) {
      const min = Number(r.min);
      const max = Number(r.max);
      if (!Number.isFinite(min) || !Number.isFinite(max) || min > max) return { ok: false, error: `Invalid range for ${key}` };
      if (key === "age" && (min < 18 || max > 99)) return { ok: false, error: "Age criteria must be between 18 and 99" };
      entry.min = min; entry.max = max;
    } else if ("values" in r) {
      if (!Array.isArray(r.values) || r.values.length > 40 || r.values.some((x) => typeof x !== "string" || x.length > 80)) {
        return { ok: false, error: `Invalid values for ${key}` };
      }
      entry.values = (r.values as string[]).map((x) => x.trim()).filter(Boolean);
    } else if ("value" in r) {
      if (key === "radiusKm") {
        const n = Number(r.value);
        if (!Number.isFinite(n) || n <= 0 || n > 20000) return { ok: false, error: "Invalid radius" };
        entry.value = Math.round(n);
      } else if (typeof r.value === "boolean") entry.value = r.value;
      else return { ok: false, error: `Invalid value for ${key}` };
    } else return { ok: false, error: `Criterion ${key} has no value` };
    out[key] = entry;
  }
  return { ok: true, criteria: out as BlueprintCriteria };
}
