/** Activation (18+ gate + one-time DOB), profile maintenance, privacy settings and self view. */
import { flattenGeoSeed, type GeoSeedPlace } from "../data/geo";
import { ageOn, isAdultDob, parseDob, roundCell } from "../engines/age-geo";
import { materialVersion } from "../engines/blueprint";
import { fail, LIMITS } from "../settings";
import { StoreConflictError } from "../store";
import type {
  ConnectionsConfig, Gender, NikahDetails, Pillar, PhotoMode, ProfileAttributes, ProfileRow, VisibilityMode,
} from "../types";
import { PILLARS } from "../types";
import type { Deps } from "./deps";
import { DAY_MS } from "./deps";
import { getConfig, loadFacts, requireViewer } from "./facts";
import { enqueueProfileEvent } from "./jobs";
import { audit, int, list, oneOf, text } from "./util";

const GENDERS = ["man", "woman", "non_binary"] as const;
const VIS = ["discoverable", "private_browsing", "request_only", "completely_hidden"] as const;
const PHOTO_MODES = ["normal", "face_blurred", "silhouette"] as const;
const E164 = /^\+[1-9]\d{7,14}$/;

let GEO_INDEX: Map<string, GeoSeedPlace> | null = null;
const geoKey = (cc: string, ...parts: string[]) => [cc.toUpperCase(), ...parts.map((p) => p.trim().toLowerCase())].join("|");
function geoIndex() {
  if (GEO_INDEX) return GEO_INDEX;
  const idx = new Map<string, GeoSeedPlace>();
  const byId = new Map(flattenGeoSeed().map((p) => [p.id, p]));
  for (const p of byId.values()) {
    const parent = p.parentId ? byId.get(p.parentId) : undefined;
    const grand = parent?.parentId ? byId.get(parent.parentId) : undefined;
    if (p.kind === "country") idx.set(geoKey(p.countryCode), p);
    else if (p.kind === "region") idx.set(geoKey(p.countryCode, p.name), p);
    else if (p.kind === "city") idx.set(geoKey(p.countryCode, parent?.name ?? "", p.name), p);
    else if (p.kind === "locality") idx.set(geoKey(p.countryCode, grand?.name ?? "", parent?.name ?? "", p.name), p);
  }
  GEO_INDEX = idx;
  return idx;
}

/** Best-known approximate centre for a place; coarse by construction (never an exact address). */
export function resolveCell(country: string, region: string, city: string, locality: string): { lat: number; lng: number } | null {
  const idx = geoIndex();
  const hit = (locality && idx.get(geoKey(country, region, city, locality)))
    || (city && idx.get(geoKey(country, region, city)))
    || (region && idx.get(geoKey(country, region)))
    || idx.get(geoKey(country));
  return hit && hit.lat != null && hit.lng != null ? { lat: hit.lat, lng: hit.lng } : null;
}

function cleanAttributes(v: unknown): ProfileAttributes {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out: ProfileAttributes = {};
  const strKeys = [
    "nationality", "educationLevel", "occupation", "industry", "maritalStatus", "wantsChildren", "openToPartnerWithChildren",
    "complexion", "bodyBuild", "hairstyle", "tattoos", "piercings", "smoking", "drinking", "relocation", "longDistance",
  ] as const;
  for (const k of strKeys) {
    const s = text(o[k], 60);
    if (s) out[k] = s;
  }
  if (o.childrenCount != null) out.childrenCount = int(o.childrenCount, 0, 20, 0);
  if (o.heightCm != null) out.heightCm = int(o.heightCm, 100, 250, 0) || undefined;
  if (o.preferredPartnerAgeMin != null) out.preferredPartnerAgeMin = int(o.preferredPartnerAgeMin, 18, 99, 18);
  if (o.preferredPartnerAgeMax != null) out.preferredPartnerAgeMax = int(o.preferredPartnerAgeMax, 18, 99, 99);
  if (out.preferredPartnerAgeMin != null && out.preferredPartnerAgeMax != null && out.preferredPartnerAgeMin > out.preferredPartnerAgeMax) {
    fail(400, "invalid_input", "Preferred partner age range is inverted");
  }
  return out;
}

function cleanNikah(v: unknown): NikahDetails {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out: NikahDetails = {};
  for (const k of ["tradition", "practiceLevel", "prayerExpectation", "marriageTimeline", "familyInvolvement"] as const) {
    const s = text(o[k], 60);
    if (s) out[k] = s;
  }
  if (typeof o.waliEnabled === "boolean") out.waliEnabled = o.waliEnabled;
  return out;
}

function validIds(values: string[], ids: string[], what: string): string[] {
  const bad = values.filter((x) => !ids.includes(x));
  if (bad.length > 0) fail(400, "invalid_input", `Unknown ${what}: ${bad.join(", ")}`);
  return values;
}

/** Validates and normalises the writable profile fields present in `input`. Unknown keys are ignored. */
export function parseProfilePatch(input: Record<string, unknown>, cfg: ConnectionsConfig): Partial<ProfileRow> {
  const p: Partial<ProfileRow> = {};
  if ("displayName" in input) p.displayName = text(input.displayName, 40, 2, "Display name");
  if ("gender" in input) p.gender = oneOf<Gender>(input.gender, GENDERS, "gender");
  if ("headline" in input) p.headline = text(input.headline, 120);
  if ("bio" in input) p.bio = text(input.bio, 1200);
  if ("countryCode" in input) {
    const c = text(input.countryCode, 2, 2, "Country").toUpperCase();
    if (!/^[A-Z]{2}$/.test(c)) fail(400, "invalid_input", "Invalid country code");
    p.countryCode = c;
  }
  for (const k of ["stateRegion", "city", "locality"] as const) if (k in input) p[k] = text(input[k], 80);
  if ("enabledPillars" in input) {
    const pillars = list(input.enabledPillars, 3) as Pillar[];
    p.enabledPillars = validIds(pillars, [...PILLARS], "pillar") as Pillar[];
  }
  if ("visLove" in input) p.visLove = oneOf<VisibilityMode>(input.visLove, VIS, "love visibility");
  if ("visFriends" in input) p.visFriends = oneOf<VisibilityMode>(input.visFriends, VIS, "friends visibility");
  if ("visNikah" in input) p.visNikah = oneOf<VisibilityMode>(input.visNikah, VIS, "nikah visibility");
  if ("showDistance" in input) p.showDistance = Boolean(input.showDistance);
  if ("photoMode" in input) p.photoMode = oneOf<PhotoMode>(input.photoMode, PHOTO_MODES, "photo mode");
  if ("romanticIntentions" in input) {
    p.romanticIntentions = validIds(list(input.romanticIntentions, 8), cfg.categories.relationship.filter((c) => c.active).map((c) => c.id), "intention");
  }
  if ("romanticInterestedIn" in input) p.romanticInterestedIn = list(input.romanticInterestedIn, 3).map((g) => oneOf<Gender>(g, GENDERS, "gender"));
  if ("friendshipCategories" in input) {
    p.friendshipCategories = validIds(list(input.friendshipCategories, cfg.categories.friendship.length), cfg.categories.friendship.filter((c) => c.active).map((c) => c.id), "friendship category");
  }
  if ("friendshipGenders" in input) p.friendshipGenders = list(input.friendshipGenders, 4).map((g) => oneOf(g, [...GENDERS, "any"] as const, "friendship gender"));
  if ("interests" in input) p.interests = list(input.interests, 20, 40);
  if ("languages" in input) p.languages = list(input.languages, 10, 40);
  if ("attributes" in input) p.attributes = cleanAttributes(input.attributes);
  if ("nikah" in input) p.nikah = cleanNikah(input.nikah);
  if ("allowIntroductions" in input) p.allowIntroductions = Boolean(input.allowIntroductions);
  if ("allowReciprocalFit" in input) p.allowReciprocalFit = Boolean(input.allowReciprocalFit);
  return p;
}

export function completionScore(p: ProfileRow, photoCount: number, answerCount: number, verified: boolean): number {
  let s = 0;
  if (p.displayName) s += 10;
  if (p.headline) s += 5;
  if (p.bio.length >= 40) s += 15;
  if (p.city || p.stateRegion) s += 10;
  if (p.interests.length >= 3) s += 10;
  if (p.languages.length >= 1) s += 5;
  if (Object.keys(p.attributes).length >= 3) s += 10;
  if (photoCount >= 1) s += 15;
  if (answerCount >= 5) s += 10;
  if (verified) s += 10;
  return Math.min(100, s);
}

export interface SensitiveInput {
  religion?: string | null; denomination?: string | null; ethnicity?: string | null;
  discloseReligion?: boolean; discloseEthnicity?: boolean;
}

async function saveSensitive(deps: Deps, userId: string, input: SensitiveInput, cfg: ConnectionsConfig) {
  const cur = await deps.store.one("sensitive", { userId });
  const religion = "religion" in input ? (input.religion ? text(input.religion, 40) : null) : cur?.religion ?? null;
  const ethnicity = "ethnicity" in input ? (input.ethnicity ? text(input.ethnicity, 40) : null) : cur?.ethnicity ?? null;
  if (religion && !cfg.religions.includes(religion)) fail(400, "invalid_input", "Unknown religion option");
  if (ethnicity && !cfg.ethnicities.includes(ethnicity)) fail(400, "invalid_input", "Unknown ethnicity option");
  await deps.store.upsert("sensitive", {
    userId,
    religion,
    denomination: "denomination" in input ? (input.denomination ? text(input.denomination, 60) : null) : cur?.denomination ?? null,
    ethnicity,
    // Disclosure is an explicit opt-in; absence of consent never discloses.
    discloseReligion: "discloseReligion" in input ? input.discloseReligion === true : cur?.discloseReligion ?? false,
    discloseEthnicity: "discloseEthnicity" in input ? input.discloseEthnicity === true : cur?.discloseEthnicity ?? false,
    updatedAt: deps.now(),
  }, ["userId"]);
}

export async function setWhatsappNumber(deps: Deps, userId: string, e164: string | null) {
  if (e164 !== null && !E164.test(e164)) fail(400, "invalid_input", "Use international format, for example +2348012345678");
  await deps.store.upsert("contacts", { userId, whatsappE164: e164, updatedAt: deps.now() }, ["userId"]);
  if (e164 === null) {
    // Removing the number ends every per-chat share.
    await deps.store.update("chatWhatsapp", { ownerUserId: userId }, { enabled: false, enabledAt: null, updatedAt: deps.now() });
  }
}

export interface ActivationInput extends Record<string, unknown> {
  dateOfBirth?: string;
  sensitive?: SensitiveInput;
  whatsapp?: string | null;
  lat?: number;
  lng?: number;
}

function applyCells(patch: Partial<ProfileRow>, current: Partial<ProfileRow>, input: Record<string, unknown>) {
  const lat = Number(input.lat);
  const lng = Number(input.lng);
  if (input.lat != null && input.lng != null && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
    patch.latCell = roundCell(lat);
    patch.lngCell = roundCell(lng);
    return;
  }
  const moved = ["countryCode", "stateRegion", "city", "locality"].some((k) => k in patch);
  if (moved || current.latCell == null) {
    const m = { ...current, ...patch };
    const c = resolveCell(m.countryCode ?? "", m.stateRegion ?? "", m.city ?? "", m.locality ?? "");
    if (c) { patch.latCell = roundCell(c.lat); patch.lngCell = roundCell(c.lng); }
  }
}

/** Server-side 18+ gate. The DOB is collected once, stored privately, locked, and never echoed back. */
export async function activate(deps: Deps, userId: string, input: ActivationInput) {
  const acct = await deps.store.one("accounts", { id: userId });
  if (!acct) return fail(401, "no_account", "Sign in to TRC first");
  if (acct.role !== "member") return fail(403, "members_only", "TRC Connections is available to TRC members");
  const cfg = await getConfig(deps);
  const now = deps.now();

  const existingDob = await deps.store.one("dobs", { userId });
  const dobInput = typeof input.dateOfBirth === "string" ? input.dateOfBirth.trim() : "";

  if (deps.ageGateway) {
    // Canonical central TRC age service path (reuses JAPA/Connections DOBs, locks underage globally, blocks conflicts)
    const central = await deps.ageGateway.getStatus(userId);
    if (central.requiresReconciliation) {
      return fail(
        403,
        "age_conflict_pending_review",
        "Your date-of-birth records conflict across TRC features and are awaiting staff reconciliation.",
      );
    }
    if (central.attested && !central.isAdult) {
      await audit(deps, { id: userId, role: acct.role }, "activation_denied_underage", "account", userId, {
        source: "central_age_service",
      });
      return fail(403, "underage", "TRC Connections is for adults aged 18 and above");
    }
    if (central.attested && central.isAdult) {
      const syncedDob = await deps.ageGateway.syncAdultDobToConnections(userId);
      if (dobInput && syncedDob && dobInput !== syncedDob) {
        fail(409, "dob_locked", "Date of birth cannot be changed. Contact support if it is wrong.");
      }
      if (!existingDob && syncedDob) {
        try {
          await deps.store.insert("dobs", { userId, dateOfBirth: syncedDob, source: "self_declared", lockedAt: now });
        } catch (e) {
          if (!(e instanceof StoreConflictError)) throw e;
        }
      }
    } else {
      // Unattested account: submit once to central TRC age service (locks both adult & underage globally)
      const recorded = await deps.ageGateway.recordAttestation(userId, dobInput);
      if (!recorded.ok) {
        if (recorded.code === "UNDERAGE") {
          await audit(deps, { id: userId, role: acct.role }, "activation_denied_underage", "account", userId, {});
          return fail(403, "underage", recorded.message);
        }
        if (recorded.code === "AGE_CONFLICT_PENDING_REVIEW") {
          return fail(403, "age_conflict_pending_review", recorded.message);
        }
        if (recorded.code === "AGE_LOCKED") {
          return fail(409, "dob_locked", recorded.message);
        }
        return fail(400, "invalid_dob", recorded.message);
      }
      if (!existingDob) {
        try {
          await deps.store.insert("dobs", { userId, dateOfBirth: dobInput, source: "self_declared", lockedAt: now });
        } catch (e) {
          if (!(e instanceof StoreConflictError)) throw e;
        }
      }
    }
  } else if (existingDob) {
    if (dobInput && dobInput !== existingDob.dateOfBirth) fail(409, "dob_locked", "Date of birth cannot be changed. Contact support if it is wrong.");
  } else {
    if (!parseDob(dobInput)) return fail(400, "invalid_dob", "Enter your date of birth as YYYY-MM-DD");
    if (ageOn(dobInput, now) > LIMITS.maxAge) return fail(400, "invalid_dob", "Enter a valid date of birth");
    if (!isAdultDob(dobInput, now, LIMITS.minAge)) {
      await audit(deps, { id: userId, role: acct.role }, "activation_denied_underage", "account", userId, {});
      return fail(403, "underage", "TRC Connections is for adults aged 18 and above");
    }
    try {
      await deps.store.insert("dobs", { userId, dateOfBirth: dobInput, source: "self_declared", lockedAt: now });
    } catch (e) {
      if (!(e instanceof StoreConflictError)) throw e;
    }
  }

  const existing = await deps.store.one("profiles", { userId });
  const patch = parseProfilePatch(input, cfg);
  if (!existing) {
    if (!patch.displayName) fail(400, "invalid_input", "Display name is required");
    if (!patch.gender) fail(400, "invalid_input", "Gender is required");
    const pillars = patch.enabledPillars ?? [];
    if (pillars.length === 0) fail(400, "invalid_input", "Choose at least one of Love, Friends or Nikah");
    // A newly enabled pillar defaults to private browsing (never silently discoverable).
    for (const pl of pillars) {
      const k = pl === "love" ? "visLove" : pl === "friends" ? "visFriends" : "visNikah";
      if (!(k in patch)) patch[k] = "private_browsing";
    }
  }
  applyCells(patch, existing ?? {}, input);
  if (input.sensitive) await saveSensitive(deps, userId, input.sensitive, cfg);
  if ("whatsapp" in input && input.whatsapp !== undefined) await setWhatsappNumber(deps, userId, input.whatsapp);

  let row: ProfileRow;
  if (existing) {
    const [u] = await deps.store.update("profiles", { userId }, { ...patch, updatedAt: now });
    row = u;
  } else {
    row = await deps.store.insert("profiles", {
      headline: "", bio: "", countryCode: "", stateRegion: "", city: "", locality: "", latCell: null, lngCell: null,
      enabledPillars: [], visLove: "completely_hidden", visFriends: "completely_hidden", visNikah: "completely_hidden",
      showDistance: true, photoMode: "normal", romanticIntentions: [], romanticInterestedIn: [], friendshipCategories: [],
      friendshipGenders: [], interests: [], languages: [], attributes: {}, nikah: {}, allowIntroductions: true,
      allowReciprocalFit: false, introVideoMediaId: null, status: "active", snoozedUntil: null, completionScore: 0,
      profileVersion: "", deletedAt: null,
      ...patch, userId, activatedAt: now, lastActiveAt: now, createdAt: now, updatedAt: now,
    });
  }
  await refreshDerived(deps, userId);
  await audit(deps, { id: userId, role: acct.role }, existing ? "profile_updated" : "activated", "profile", userId, { pillars: row.enabledPillars });
  await enqueueProfileEvent(deps, userId, existing ? "profile_updated" : "new_member");
  return getMyProfile(deps, userId);
}

/** Recomputes profileVersion + completionScore from the stored state. Returns whether the material version changed. */
export async function refreshDerived(deps: Deps, userId: string): Promise<boolean> {
  const facts = await loadFacts(deps, userId);
  if (!facts) return false;
  const [photos, answers] = await Promise.all([
    deps.store.count("media", { ownerUserId: userId, kind: "photo", moderationStatus: { in: ["pending", "approved"] } }),
    deps.store.count("answers", { userId }),
  ]);
  const version = materialVersion(facts);
  const score = completionScore(facts.profile, photos, answers, facts.verified);
  const changed = version !== facts.profile.profileVersion;
  if (changed || score !== facts.profile.completionScore) {
    await deps.store.update("profiles", { userId }, { profileVersion: version, completionScore: score });
  }
  return changed;
}

export async function updateProfile(deps: Deps, userId: string, input: Record<string, unknown>) {
  const facts = await requireViewer(deps, userId);
  const cfg = await getConfig(deps);
  const patch = parseProfilePatch(input, cfg);
  const visChanged = (["visLove", "visFriends", "visNikah", "enabledPillars"] as const).some(
    (k) => k in patch && JSON.stringify(patch[k]) !== JSON.stringify(facts.profile[k]),
  );
  applyCells(patch, facts.profile, input);
  if (input.sensitive) await saveSensitive(deps, userId, input.sensitive as SensitiveInput, cfg);
  if ("whatsapp" in input) await setWhatsappNumber(deps, userId, (input.whatsapp as string | null) ?? null);
  if (Object.keys(patch).length > 0) await deps.store.update("profiles", { userId }, { ...patch, updatedAt: deps.now() });
  const changed = await refreshDerived(deps, userId);
  if (changed || input.sensitive) await enqueueProfileEvent(deps, userId, visChanged ? "visibility_changed" : "profile_updated");
  await audit(deps, { id: userId }, "profile_updated", "profile", userId, { fields: Object.keys(patch) });
  return getMyProfile(deps, userId);
}

export async function snooze(deps: Deps, userId: string, days: number | null) {
  await requireViewer(deps, userId);
  const until = days ? deps.now() + int(days, 1, 90, 7) * DAY_MS : null;
  await deps.store.update("profiles", { userId }, { snoozedUntil: until, updatedAt: deps.now() });
  await enqueueProfileEvent(deps, userId, "visibility_changed");
  return { snoozedUntil: until };
}

export async function deactivate(deps: Deps, userId: string, mode: "deactivate" | "reactivate" | "delete") {
  const f = await loadFacts(deps, userId);
  if (!f) return fail(404, "not_activated", "No Connections profile");
  const now = deps.now();
  if (mode === "reactivate") {
    if (f.profile.status === "suspended") return fail(403, "suspended", "This profile is suspended by moderators");
    if (f.profile.status === "deleted") return fail(409, "deleted", "A deleted profile cannot be restored");
    await deps.store.update("profiles", { userId }, { status: "active", updatedAt: now });
    await enqueueProfileEvent(deps, userId, "visibility_changed");
    return { status: "active" as const };
  }
  if (f.profile.status === "suspended") return fail(403, "suspended", "This profile is suspended by moderators");
  const status = mode === "delete" ? "deleted" : "deactivated";
  await deps.store.update("profiles", { userId }, {
    status, updatedAt: now, deletedAt: mode === "delete" ? now : null,
    ...(mode === "delete" ? { visLove: "completely_hidden", visFriends: "completely_hidden", visNikah: "completely_hidden" } : {}),
  } as Partial<ProfileRow>);
  // Leaving ends every live relationship surface.
  await deps.store.update("matches", { status: "active", userA: userId }, { status: "unmatched", unmatchedAt: now, unmatchedBy: userId });
  await deps.store.update("matches", { status: "active", userB: userId }, { status: "unmatched", unmatchedAt: now, unmatchedBy: userId });
  await deps.store.update("requests", { ownerUserId: userId, status: { in: ["published", "paused"] } }, { status: "cancelled", updatedAt: now });
  await deps.store.update("photoPermissions", { ownerUserId: userId, revokedAt: null }, { revokedAt: now });
  await audit(deps, { id: userId }, mode === "delete" ? "profile_deleted" : "profile_deactivated", "profile", userId, {});
  return { status };
}

/** The member's own view. Includes private-by-design fields they supplied, but never the DOB itself. */
export async function getMyProfile(deps: Deps, userId: string) {
  const [facts, acct, centralAge] = await Promise.all([
    loadFacts(deps, userId),
    deps.store.one("accounts", { id: userId }),
    deps.ageGateway ? deps.ageGateway.getStatus(userId) : Promise.resolve(null),
  ]);
  const safeAge = centralAge
    ? {
        state: centralAge.state,
        attested: centralAge.attested,
        isAdult: centralAge.isAdult,
        requiresReconciliation: centralAge.requiresReconciliation,
        ageYears: centralAge.ageYears,
      }
    : null;
  if (!facts) {
    return {
      activated: false as const,
      accountRole: acct?.role ?? "member",
      ageStatus: safeAge,
    };
  }
  const [contact, ents] = await Promise.all([deps.store.one("contacts", { userId }), deps.store.select("verifications", { userId })]);
  const num = contact?.whatsappE164 ?? null;
  return {
    activated: true as const,
    accountRole: acct?.role ?? facts.role,
    ageStatus: safeAge,
    age: facts.age,
    profile: facts.profile,
    sensitive: { religion: facts.religion, denomination: facts.denomination, ethnicity: facts.ethnicity, discloseReligion: facts.discloseReligion, discloseEthnicity: facts.discloseEthnicity },
    whatsapp: num ? { set: true, masked: `${num.slice(0, 4)}•••${num.slice(-2)}` } : { set: false, masked: null },
    verified: facts.verified,
    verification: ents.sort((a, b) => b.createdAt - a.createdAt)[0]?.status ?? null,
  };
}
