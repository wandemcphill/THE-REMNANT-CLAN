/** Assembles MemberFacts (profile + server-computed age + consented sensitive data + verification + answers). */
import { resolveConfig } from "../config";
import { ageOn } from "../engines/age-geo";
import { answersToFacts } from "../engines/compatibility";
import { fail } from "../settings";
import type { ConnectionsConfig, MemberFacts, Pillar, QuestionRow } from "../types";
import type { Deps } from "./deps";

export async function getConfig(deps: Deps): Promise<ConnectionsConfig> {
  const s = await deps.store.one("settings", { id: "default" });
  return resolveConfig(s?.config);
}

export async function activeQuestions(deps: Deps, pillar?: Pillar): Promise<QuestionRow[]> {
  const rows = await deps.store.select("questions", { isActive: true }, { order: ["sortOrder", "asc"] });
  return pillar ? rows.filter((q) => q.pillars.includes(pillar)) : rows;
}

export async function loadFactsBatch(deps: Deps, ids: string[]): Promise<Map<string, MemberFacts>> {
  const out = new Map<string, MemberFacts>();
  const unique = [...new Set(ids)];
  if (unique.length === 0) return out;
  const now = deps.now();
  const [profiles, dobs, sens, ver, answers, accounts] = await Promise.all([
    deps.store.select("profiles", { userId: { in: unique } }),
    deps.store.select("dobs", { userId: { in: unique } }),
    deps.store.select("sensitive", { userId: { in: unique } }),
    deps.store.select("verifications", { userId: { in: unique }, status: "verified" }),
    deps.store.select("answers", { userId: { in: unique } }),
    deps.store.select("accounts", { id: { in: unique } }),
  ]);
  const by = <T extends { userId: string }>(rows: T[]) => new Map(rows.map((r) => [r.userId, r]));
  const dobBy = by(dobs);
  const sensBy = by(sens);
  const verified = new Set(ver.filter((v) => v.expiresAt == null || v.expiresAt > now).map((v) => v.userId));
  const roleBy = new Map(accounts.map((a) => [a.id, a.role]));
  const ansBy = new Map<string, typeof answers>();
  for (const a of answers) {
    const l = ansBy.get(a.userId) ?? [];
    l.push(a);
    ansBy.set(a.userId, l);
  }
  for (const p of profiles) {
    const dob = dobBy.get(p.userId);
    if (!dob) continue; // no DOB on file => never discoverable
    const s = sensBy.get(p.userId);
    out.set(p.userId, {
      profile: p,
      age: ageOn(dob.dateOfBirth, now),
      religion: s?.religion ?? null,
      denomination: s?.denomination ?? null,
      ethnicity: s?.ethnicity ?? null,
      discloseReligion: Boolean(s?.discloseReligion),
      discloseEthnicity: Boolean(s?.discloseEthnicity),
      verified: verified.has(p.userId),
      answers: answersToFacts(ansBy.get(p.userId) ?? []),
      role: roleBy.get(p.userId) ?? "unknown",
    });
  }
  return out;
}

export async function loadFacts(deps: Deps, userId: string): Promise<MemberFacts | null> {
  return (await loadFactsBatch(deps, [userId])).get(userId) ?? null;
}

/** Every user the viewer has blocked or who has blocked the viewer. */
export async function blockedSet(deps: Deps, userId: string): Promise<Set<string>> {
  const [a, b] = await Promise.all([
    deps.store.select("blocks", { blockerUserId: userId }),
    deps.store.select("blocks", { blockedUserId: userId }),
  ]);
  return new Set([...a.map((x) => x.blockedUserId), ...b.map((x) => x.blockerUserId)]);
}

export async function requireViewer(deps: Deps, userId: string): Promise<MemberFacts> {
  if (deps.ageGateway) {
    const central = await deps.ageGateway.getStatus(userId);
    if (central.requiresReconciliation) {
      return fail(
        403,
        "age_conflict_pending_review",
        "Your date-of-birth records conflict across TRC features and are awaiting staff review",
      );
    }
    if (central.attested && !central.isAdult) {
      return fail(403, "underage", "TRC Connections is restricted to adults aged 18 and above");
    }
  }
  const f = await loadFacts(deps, userId);
  if (!f) return fail(403, "not_activated", "Activate TRC Connections before using it");
  if (f.profile.status !== "active") return fail(403, "profile_inactive", "Your Connections profile is not active");
  return f;
}
