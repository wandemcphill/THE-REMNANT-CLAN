/**
 * TRC Central Server-Side Account Age Attestation Service.
 *
 * Single authoritative source of truth for TRC 18+ eligibility across:
 *  - TRC Connections
 *  - JAPA
 *  - TRC Raffle underage/conflict protection
 *
 * Security & privacy invariants:
 *  - Caller MUST derive `userId` server-side from Supabase auth (`auth.getUser()`).
 *  - Raw `date_of_birth` is NEVER included in `AccountAgeStatus` or client responses.
 *  - Underage declarations ARE locked once stored so minors cannot retry in another feature.
 *  - Conflicting legacy DOBs (`connections_private_dob` vs `japa_players.date_of_birth`)
 *    NEVER silently favor the adult date; they enter `conflict_pending_review` and block
 *    all adult-only actions until resolved by an audited clan admin (no self-resolution).
 *  - Age attestation is strictly distinct from identity verification (Didit / BVN-NIN / KYC).
 */

import type { SupabaseClient } from "@supabase/supabase-js";
import { createServiceRoleClient } from "@/lib/automation-auth";
import {
  TRC_ADULT_AGE_YEARS,
  TRC_MAX_PLAUSIBLE_AGE_YEARS,
  type AccountAgeStatus,
  type AdultRequirementResult,
  type AgeServiceStore,
  type CanonicalAgeRow,
  type LegacyDobSnapshot,
  type RecordAgeAttestationResult,
  type StaffResolveAgeResult,
} from "./types";

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function parseIsoDob(iso: string): { year: number; month: number; day: number } | null {
  const m = ISO_DATE_RE.exec(iso.trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  const dt = new Date(Date.UTC(year, month - 1, day));
  if (
    dt.getUTCFullYear() !== year ||
    dt.getUTCMonth() !== month - 1 ||
    dt.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function computeAgeYearsUtc(dobIso: string, now: Date = new Date()): number | null {
  const parts = parseIsoDob(dobIso);
  if (!parts) return null;
  let age = now.getUTCFullYear() - parts.year;
  const curMonth = now.getUTCMonth() + 1;
  const curDay = now.getUTCDate();
  if (curMonth < parts.month || (curMonth === parts.month && curDay < parts.day)) {
    age -= 1;
  }
  return age;
}

export function validateDobString(
  dobIso: string,
  now: Date = new Date(),
):
  | { ok: true; normalized: string; ageYears: number; isAdult: boolean }
  | { ok: false; reason: "invalid_format" | "invalid_date" | "in_future" | "too_old"; message: string } {
  if (typeof dobIso !== "string" || !ISO_DATE_RE.test(dobIso.trim())) {
    return { ok: false, reason: "invalid_format", message: "Enter your date of birth as YYYY-MM-DD." };
  }
  const normalized = dobIso.trim();
  const parsed = parseIsoDob(normalized);
  if (!parsed) {
    return { ok: false, reason: "invalid_date", message: "That date of birth is not a real calendar date." };
  }
  const ageYears = computeAgeYearsUtc(normalized, now);
  if (ageYears === null || ageYears < 0) {
    return { ok: false, reason: "in_future", message: "Date of birth cannot be in the future." };
  }
  if (ageYears > TRC_MAX_PLAUSIBLE_AGE_YEARS) {
    return { ok: false, reason: "too_old", message: "Enter a valid date of birth." };
  }
  return {
    ok: true,
    normalized,
    ageYears,
    isAdult: ageYears >= TRC_ADULT_AGE_YEARS,
  };
}

export function deriveAgeStatusFromRow(
  userId: string,
  row: CanonicalAgeRow | null,
  now: Date = new Date(),
): AccountAgeStatus {
  if (!row) {
    return {
      userId,
      state: "unattested",
      attested: false,
      isAdult: false,
      requiresReconciliation: false,
      ageYears: null,
      source: null,
      verificationStatus: null,
      lockedAt: null,
    };
  }

  if (row.status === "conflict_pending_review") {
    return {
      userId,
      state: "conflict_pending_review",
      attested: true,
      isAdult: false,
      requiresReconciliation: true,
      ageYears: null,
      source: row.source,
      verificationStatus: row.verification_status,
      lockedAt: row.locked_at,
    };
  }

  // Threshold-only features may accept a recorded 18+ self-declaration without storing a DOB.
  // Connections/JAPA still require a DOB below because they calculate age bands and eligibility.
  if (!row.date_of_birth && row.adult_declaration_at) {
    return {
      userId,
      state: "adult",
      attested: true,
      isAdult: true,
      requiresReconciliation: false,
      ageYears: null,
      source: row.source,
      verificationStatus: row.verification_status,
      lockedAt: row.locked_at,
    };
  }

  if (!row.date_of_birth) {
    return {
      userId,
      state: "conflict_pending_review",
      attested: true,
      isAdult: false,
      requiresReconciliation: true,
      ageYears: null,
      source: row.source,
      verificationStatus: row.verification_status,
      lockedAt: row.locked_at,
    };
  }

  const ageYears = computeAgeYearsUtc(row.date_of_birth, now);
  const isAdult = ageYears !== null && ageYears >= TRC_ADULT_AGE_YEARS;

  return {
    userId,
    state: isAdult ? "adult" : "underage",
    attested: true,
    isAdult,
    requiresReconciliation: false,
    ageYears,
    source: row.source,
    verificationStatus: row.verification_status,
    lockedAt: row.locked_at,
  };
}

/** Detects missing relation errors from either Postgres SQL (`42P01`) or PostgREST schema cache (`PGRST205`). */
export function isMissingRelationError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { code?: unknown; message?: unknown };
  const code = String(e.code ?? "");
  if (code === "42P01" || code === "PGRST205") return true;
  const msg = String(e.message ?? "");
  return /Could not find the table .* in the schema cache|relation .* does not exist/i.test(msg);
}

/** Supabase service-role store implementation for `trc_account_age_attestations`. */
export function createSupabaseAgeStore(svc: SupabaseClient): AgeServiceStore {
  return {
    async getCanonicalRow(userId: string): Promise<CanonicalAgeRow | null> {
      const { data, error } = await svc
        .from("trc_account_age_attestations")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) {
        if (isMissingRelationError(error)) return null;
        throw error;
      }
      return (data as CanonicalAgeRow | null) ?? null;
    },

    async getLegacyDobs(userId: string): Promise<LegacyDobSnapshot> {
      const [connRes, japaRes] = await Promise.all([
        svc
          .from("connections_private_dob")
          .select("date_of_birth, locked_at")
          .eq("user_id", userId)
          .maybeSingle(),
        svc
          .from("japa_players")
          .select("date_of_birth, age_attested_at")
          .eq("trc_user_id", userId)
          .maybeSingle(),
      ]);

      const connRow = connRes.error ? null : (connRes.data as { date_of_birth: string; locked_at: string } | null);
      const japaRow = japaRes.error
        ? null
        : (japaRes.data as { date_of_birth: string | null; age_attested_at: string | null } | null);

      return {
        connectionsDob: connRow?.date_of_birth ?? null,
        connectionsLockedAt: connRow?.locked_at ?? null,
        japaDob: japaRow?.date_of_birth ?? null,
        japaAttestedAt: japaRow?.age_attested_at ?? null,
        hasJapaPlayerRow: Boolean(japaRow),
      };
    },

    async upsertCanonicalRow(row): Promise<CanonicalAgeRow> {
      const { data, error } = await svc
        .from("trc_account_age_attestations")
        .upsert(row, { onConflict: "user_id" })
        .select("*")
        .single();
      if (error) {
        if (isMissingRelationError(error)) {
          const nowIso = new Date().toISOString();
          return {
            user_id: row.user_id,
            date_of_birth: row.date_of_birth,
            adult_declaration_at: row.adult_declaration_at ?? null,
            status: row.status,
            source: row.source,
            verification_status: row.verification_status,
            attested_at: row.attested_at,
            locked_at: row.locked_at,
            legacy_sources: row.legacy_sources,
            conflict_reason: row.conflict_reason ?? null,
            resolved_by: row.resolved_by ?? null,
            resolved_at: row.resolved_at ?? null,
            resolution_note: row.resolution_note ?? null,
            updated_at: nowIso,
          };
        }
        throw error;
      }
      return data as CanonicalAgeRow;
    },

    async appendAuditLog(entry): Promise<void> {
      const { error } = await svc.from("trc_account_age_audit_logs").insert({
        user_id: entry.user_id,
        actor_user_id: entry.actor_user_id ?? null,
        action: entry.action,
        previous_status: entry.previous_status ?? null,
        new_status: entry.new_status,
        source: entry.source,
        reason: entry.reason ?? null,
        metadata: entry.metadata ?? {},
      });
      if (error && !isMissingRelationError(error)) {
        throw error;
      }
    },

    async syncLegacyJapaDob(userId: string, dateOfBirth: string, verifiedBy: string): Promise<void> {
      const { data: existing } = await svc
        .from("japa_players")
        .select("id, date_of_birth")
        .eq("trc_user_id", userId)
        .maybeSingle();

      if (existing) {
        if (existing.date_of_birth !== dateOfBirth) {
          await svc
            .from("japa_players")
            .update({
              date_of_birth: dateOfBirth,
              age_attested_at: new Date().toISOString(),
              age_verified_by: verifiedBy,
            })
            .eq("id", existing.id);
        }
      }
    },

    async syncLegacyConnectionsDob(
      userId: string,
      dateOfBirth: string,
      source: "self_declared" | "didit" | "manual",
    ): Promise<void> {
      const age = computeAgeYearsUtc(dateOfBirth);
      if (age === null || age < TRC_ADULT_AGE_YEARS) return;

      const { data: existing } = await svc
        .from("connections_private_dob")
        .select("user_id, date_of_birth")
        .eq("user_id", userId)
        .maybeSingle();

      if (!existing) {
        await svc.from("connections_private_dob").insert({
          user_id: userId,
          date_of_birth: dateOfBirth,
          source,
          locked_at: new Date().toISOString(),
        });
      } else if (existing.date_of_birth !== dateOfBirth) {
        await svc.rpc("trc_staff_sync_connections_dob", {
          p_user_id: userId,
          p_date_of_birth: dateOfBirth,
          p_source: source,
        });
      }
    },

    async listConflictRows(limit = 100): Promise<CanonicalAgeRow[]> {
      const { data, error } = await svc
        .from("trc_account_age_attestations")
        .select("*")
        .eq("status", "conflict_pending_review")
        .order("updated_at", { ascending: false })
        .limit(limit);
      if (error) {
        if (isMissingRelationError(error)) return [];
        throw error;
      }
      return (data as CanonicalAgeRow[]) ?? [];
    },

    async userExists(userId: string): Promise<boolean> {
      const { data, error } = await svc
        .from("profiles")
        .select("id")
        .eq("id", userId)
        .maybeSingle();
      if (error) return false;
      return Boolean(data);
    },
  };
}

function resolveStore(store?: AgeServiceStore): AgeServiceStore {
  if (store) return store;
  const svc = createServiceRoleClient();
  if (!svc) {
    throw new Error("TRC age service requires SUPABASE_SERVICE_ROLE_KEY");
  }
  return createSupabaseAgeStore(svc);
}

/**
 * Reconciles legacy `connections_private_dob` and `japa_players.date_of_birth`
 * into the canonical `trc_account_age_attestations` record.
 *
 * - If both exist and differ -> marks `conflict_pending_review` (NEVER picks adult date).
 * - If both exist and match -> stores canonical `migrated_both_matched`.
 * - If only one exists -> imports it cleanly (including locked underage JAPA DOBs).
 * - If a canonical record already exists and is `staff_resolved`, preserves staff decision.
 */
export async function reconcileLegacyAgeRecords(
  userId: string,
  opts?: { store?: AgeServiceStore; now?: Date },
): Promise<AccountAgeStatus> {
  const store = resolveStore(opts?.store);
  const now = opts?.now ?? new Date();
  const nowIso = now.toISOString();

  const existing = await store.getCanonicalRow(userId);
  if (existing && existing.status === "staff_resolved") {
    return deriveAgeStatusFromRow(userId, existing, now);
  }

  const legacy = await store.getLegacyDobs(userId);
  const { connectionsDob, japaDob } = legacy;

  // Detect out-of-band conflict even if a single-source canonical row already existed
  if (connectionsDob && japaDob && connectionsDob !== japaDob) {
    if (existing?.status === "conflict_pending_review") {
      return deriveAgeStatusFromRow(userId, existing, now);
    }
    const conflictRow = await store.upsertCanonicalRow({
      user_id: userId,
      date_of_birth: null,
      status: "conflict_pending_review",
      source: "migrated_both_matched",
      verification_status: "unverified",
      attested_at: existing?.attested_at ?? nowIso,
      locked_at: nowIso,
      legacy_sources: {
        connections_private_dob: connectionsDob,
        japa_players_dob: japaDob,
        detected_at: nowIso,
      },
      conflict_reason:
        "Legacy Connections and JAPA date_of_birth records disagree; staff reconciliation required.",
    });
    await store.appendAuditLog({
      user_id: userId,
      action: "conflict_detected",
      previous_status: existing?.status ?? null,
      new_status: "conflict_pending_review",
      source: "reconcile_legacy",
      reason: "Legacy Connections and JAPA DOB records disagree",
      metadata: { has_connections_dob: true, has_japa_dob: true },
    });
    return deriveAgeStatusFromRow(userId, conflictRow, now);
  }

  if (existing) {
    return deriveAgeStatusFromRow(userId, existing, now);
  }

  if (connectionsDob && japaDob && connectionsDob === japaDob) {
    const earliest =
      legacy.connectionsLockedAt && legacy.japaAttestedAt
        ? legacy.connectionsLockedAt < legacy.japaAttestedAt
          ? legacy.connectionsLockedAt
          : legacy.japaAttestedAt
        : legacy.connectionsLockedAt ?? legacy.japaAttestedAt ?? nowIso;
    const row = await store.upsertCanonicalRow({
      user_id: userId,
      date_of_birth: connectionsDob,
      status: "attested",
      source: "migrated_both_matched",
      verification_status: "self_declared",
      attested_at: earliest,
      locked_at: earliest,
      legacy_sources: { connections_private_dob: true, japa_players_dob: true },
    });
    await store.appendAuditLog({
      user_id: userId,
      action: "migrated_legacy",
      previous_status: null,
      new_status: "attested",
      source: "migrated_both_matched",
      reason: "Matched legacy Connections and JAPA DOB records reconciled",
    });
    return deriveAgeStatusFromRow(userId, row, now);
  }

  if (connectionsDob) {
    const locked = legacy.connectionsLockedAt ?? nowIso;
    const row = await store.upsertCanonicalRow({
      user_id: userId,
      date_of_birth: connectionsDob,
      status: "attested",
      source: "migrated_connections",
      verification_status: "self_declared",
      attested_at: locked,
      locked_at: locked,
      legacy_sources: { connections_private_dob: true },
    });
    await store.appendAuditLog({
      user_id: userId,
      action: "migrated_legacy",
      previous_status: null,
      new_status: "attested",
      source: "migrated_connections",
      reason: "Reused existing Connections DOB in canonical age service",
    });
    if (legacy.hasJapaPlayerRow) {
      await store.syncLegacyJapaDob(userId, connectionsDob, "central_reconciled");
    }
    return deriveAgeStatusFromRow(userId, row, now);
  }

  if (japaDob) {
    const locked = legacy.japaAttestedAt ?? nowIso;
    const row = await store.upsertCanonicalRow({
      user_id: userId,
      date_of_birth: japaDob,
      status: "attested",
      source: "migrated_japa",
      verification_status: "self_declared",
      attested_at: locked,
      locked_at: locked,
      legacy_sources: { japa_players_dob: true },
    });
    await store.appendAuditLog({
      user_id: userId,
      action: "migrated_legacy",
      previous_status: null,
      new_status: "attested",
      source: "migrated_japa",
      reason: "Reused existing JAPA DOB in canonical age service",
    });
    return deriveAgeStatusFromRow(userId, row, now);
  }

  return deriveAgeStatusFromRow(userId, null, now);
}

/** Returns safe account-level age status (reconciling legacy tables automatically if needed). */
export async function getAccountAgeStatus(
  userId: string,
  opts?: { store?: AgeServiceStore; now?: Date },
): Promise<AccountAgeStatus> {
  return reconcileLegacyAgeRecords(userId, opts);
}

export async function hasAgeAttestation(
  userId: string,
  opts?: { store?: AgeServiceStore; now?: Date },
): Promise<boolean> {
  const st = await getAccountAgeStatus(userId, opts);
  return st.attested;
}

export async function isAccountAdult(
  userId: string,
  opts?: { store?: AgeServiceStore; now?: Date },
): Promise<boolean> {
  const st = await getAccountAgeStatus(userId, opts);
  return st.isAdult;
}

export async function requireAdultAccount(
  userId: string,
  context: "connections" | "japa" | "raffle" | "general",
  opts?: { store?: AgeServiceStore; now?: Date },
): Promise<AdultRequirementResult> {
  const status = await getAccountAgeStatus(userId, opts);
  if (status.state === "conflict_pending_review") {
    return {
      ok: false,
      httpStatus: 403,
      code: "AGE_CONFLICT_PENDING_REVIEW",
      message:
        "Your account has conflicting date-of-birth records across TRC features. Adult-only actions are paused until TRC staff completes a quick review.",
      status,
    };
  }
  if (!status.attested) {
    return {
      ok: false,
      httpStatus: 403,
      code: "AGE_REQUIRED",
      message:
        context === "japa"
          ? "Confirm your date of birth once to enter JAPA (18+)."
          : "Confirm your date of birth once to use 18+ TRC features.",
      status,
    };
  }
  if (!status.isAdult) {
    return {
      ok: false,
      httpStatus: 403,
      code: "UNDERAGE",
      message:
        context === "japa"
          ? "JAPA is for adults aged 18 and above. You can still browse public previews and other TRC games."
          : "This adult-only TRC feature is restricted to members aged 18 and above.",
      status,
    };
  }
  if ((context === "connections" || context === "japa") && status.ageYears === null) {
    return {
      ok: false,
      httpStatus: 403,
      code: "AGE_REQUIRED",
      message: "This feature also needs your date of birth to calculate age eligibility. Add it once here; your 18+ declaration is already saved.",
      status,
    };
  }
  return { ok: true, status };
}

/**
 * Records a user's one-time TRC account DOB attestation.
 * Locks BOTH adult (18+) AND underage (<18) dates once stored so minors cannot retry in another feature.
 * Backwards-compatibly mirrors to `japa_players.date_of_birth` (when present) and `connections_private_dob` (when adult & requested).
 */
export async function recordAgeAttestation(
  userId: string,
  dateOfBirth: string,
  source: "connections" | "japa" | "central" = "central",
  opts?: { store?: AgeServiceStore; now?: Date; syncConnectionsTable?: boolean },
): Promise<RecordAgeAttestationResult> {
  const store = resolveStore(opts?.store);
  const now = opts?.now ?? new Date();
  const nowIso = now.toISOString();

  // First reconcile any existing legacy records so already-attested users cannot overwrite DOB
  const current = await reconcileLegacyAgeRecords(userId, { store, now });

  if (current.state === "conflict_pending_review") {
    return {
      ok: false,
      httpStatus: 409,
      code: "AGE_CONFLICT_PENDING_REVIEW",
      message:
        "Your account has conflicting date-of-birth records awaiting TRC staff review. You cannot submit a new date.",
      status: current,
    };
  }

  const validated = validateDobString(dateOfBirth, now);
  if (!validated.ok) {
    return {
      ok: false,
      httpStatus: 400,
      code: "INVALID_DOB",
      message: validated.message,
    };
  }

  if (current.attested) {
    const existingRow = await store.getCanonicalRow(userId);

    // A member who first used the simple 18+ declaration may later need a DOB for
    // Connections/JAPA age calculations. Allow that single completion, then lock it.
    if (existingRow && !existingRow.date_of_birth && existingRow.adult_declaration_at) {
      const completed = await store.upsertCanonicalRow({
        user_id: userId,
        date_of_birth: validated.normalized,
        adult_declaration_at: existingRow.adult_declaration_at,
        status: "attested",
        source: "self_declared",
        verification_status: "self_declared",
        attested_at: existingRow.attested_at,
        locked_at: existingRow.locked_at,
        legacy_sources: { ...existingRow.legacy_sources, dob_added_from: source },
      });
      await store.appendAuditLog({
        user_id: userId,
        actor_user_id: userId,
        action: validated.isAdult ? "self_attested" : "self_attested_underage",
        previous_status: existingRow.status,
        new_status: "attested",
        source,
        reason: "DOB added after the member's threshold-only 18+ declaration",
        metadata: { is_adult: validated.isAdult, completed_after_adult_declaration: true },
      });
      await store.syncLegacyJapaDob(userId, validated.normalized, "self_declared");
      if (validated.isAdult && (source === "connections" || opts?.syncConnectionsTable)) {
        await store.syncLegacyConnectionsDob(userId, validated.normalized, "self_declared");
      }
      const completedStatus = deriveAgeStatusFromRow(userId, completed, now);
      if (!completedStatus.isAdult) {
        return {
          ok: false,
          httpStatus: 403,
          code: "UNDERAGE",
          message: "This feature is restricted to adults aged 18 and above.",
          status: completedStatus,
        };
      }
      return { ok: true, status: completedStatus, created: false };
    }

    if (existingRow?.date_of_birth === validated.normalized) {
      // Idempotent confirmation of exact same DOB — ensure legacy mirrors stay aligned
      await store.syncLegacyJapaDob(userId, validated.normalized, "self_declared");
      if (validated.isAdult && (source === "connections" || opts?.syncConnectionsTable)) {
        await store.syncLegacyConnectionsDob(userId, validated.normalized, "self_declared");
      }
      if (!current.isAdult) {
        return {
          ok: false,
          httpStatus: 403,
          code: "UNDERAGE",
          message: "This feature is restricted to adults aged 18 and above.",
          status: current,
        };
      }
      return { ok: true, status: current, created: false };
    }
    return {
      ok: false,
      httpStatus: 409,
      code: "AGE_LOCKED",
      message: "Your date of birth is already confirmed on TRC and cannot be changed. Contact TRC support if there was a genuine mistake.",
      status: current,
    };
  }

  // Persist and lock BOTH adult and underage declarations once
  const saved = await store.upsertCanonicalRow({
    user_id: userId,
    date_of_birth: validated.normalized,
    status: "attested",
    source: "self_declared",
    verification_status: "self_declared",
    attested_at: nowIso,
    locked_at: nowIso,
    legacy_sources: { declared_from: source },
  });

  await store.appendAuditLog({
    user_id: userId,
    actor_user_id: userId,
    action: validated.isAdult ? "self_attested" : "self_attested_underage",
    previous_status: null,
    new_status: "attested",
    source,
    reason: validated.isAdult
      ? `One-time central 18+ DOB attestation submitted via ${source}`
      : `Underage DOB locked globally via ${source}`,
    metadata: { is_adult: validated.isAdult },
  });

  // Backwards-compatible mirror to legacy tables
  await store.syncLegacyJapaDob(userId, validated.normalized, "self_declared");
  if (validated.isAdult && (source === "connections" || opts?.syncConnectionsTable)) {
    await store.syncLegacyConnectionsDob(userId, validated.normalized, "self_declared");
  }

  const nextStatus = deriveAgeStatusFromRow(userId, saved, now);
  if (!nextStatus.isAdult) {
    return {
      ok: false,
      httpStatus: 403,
      code: "UNDERAGE",
      message:
        "Adult-only TRC features are restricted to members aged 18 and above. You can still browse public previews and general TRC games.",
      status: nextStatus,
    };
  }

  return { ok: true, status: nextStatus, created: true };
}

/**
 * Records a one-time click-through 18+ declaration for features that only need an
 * adult threshold (for example sponsored giveaways). It deliberately does not create
 * a DOB; Connections/JAPA will still request a DOB when age calculation is required.
 */
export async function recordAdultSelfDeclaration(
  userId: string,
  source: "giveaway" | "raffle" | "general" = "general",
  opts?: { store?: AgeServiceStore; now?: Date },
): Promise<RecordAgeAttestationResult> {
  const store = resolveStore(opts?.store);
  const now = opts?.now ?? new Date();
  const nowIso = now.toISOString();
  const current = await reconcileLegacyAgeRecords(userId, { store, now });

  if (current.state === "conflict_pending_review") {
    return {
      ok: false,
      httpStatus: 409,
      code: "AGE_CONFLICT_PENDING_REVIEW",
      message: "Your account has conflicting date-of-birth records awaiting TRC staff review.",
      status: current,
    };
  }
  if (current.attested && !current.isAdult) {
    return {
      ok: false,
      httpStatus: 403,
      code: "UNDERAGE",
      message: "This feature is restricted to members aged 18 and above.",
      status: current,
    };
  }
  if (current.isAdult) return { ok: true, status: current, created: false };

  const saved = await store.upsertCanonicalRow({
    user_id: userId,
    date_of_birth: null,
    adult_declaration_at: nowIso,
    status: "attested",
    source: "self_declared",
    verification_status: "self_declared",
    attested_at: nowIso,
    locked_at: nowIso,
    legacy_sources: { declaration_type: "18_plus_clickthrough", declared_from: source },
  });

  await store.appendAuditLog({
    user_id: userId,
    actor_user_id: userId,
    action: "self_attested",
    previous_status: null,
    new_status: "attested",
    source,
    reason: "Member explicitly confirmed they are 18 or older on an eligible TRC feature page.",
    metadata: { is_adult: true, declaration_type: "18_plus_clickthrough", exact_dob_collected: false },
  });

  return { ok: true, status: deriveAgeStatusFromRow(userId, saved, now), created: true };
}

/**
 * Staff-audited DOB conflict resolution / genuine-error correction.
 * Strictly forbids self-resolution, requires a written reason, syncs legacy tables,
 * and logs an immutable audit event.
 */
export async function resolveAgeConflictByStaff(
  staffUserId: string,
  targetUserId: string,
  resolvedDob: string,
  reason: string,
  opts?: { store?: AgeServiceStore; now?: Date },
): Promise<StaffResolveAgeResult> {
  if (staffUserId === targetUserId) {
    return {
      ok: false,
      httpStatus: 403,
      code: "SELF_RESOLUTION_FORBIDDEN",
      message: "Staff members cannot resolve or alter their own date-of-birth record.",
    };
  }
  const cleanReason = reason.trim();
  if (cleanReason.length < 6) {
    return {
      ok: false,
      httpStatus: 400,
      code: "INVALID_REASON",
      message: "Provide a clear audit reason (at least 6 characters).",
    };
  }
  const now = opts?.now ?? new Date();
  const validated = validateDobString(resolvedDob, now);
  if (!validated.ok) {
    return {
      ok: false,
      httpStatus: 400,
      code: "INVALID_DOB",
      message: validated.message,
    };
  }

  const store = resolveStore(opts?.store);
  const exists = await store.userExists(targetUserId);
  if (!exists) {
    return {
      ok: false,
      httpStatus: 404,
      code: "USER_NOT_FOUND",
      message: "Target TRC account not found.",
    };
  }

  const existing = await store.getCanonicalRow(targetUserId);
  const nowIso = now.toISOString();

  const saved = await store.upsertCanonicalRow({
    user_id: targetUserId,
    date_of_birth: validated.normalized,
    status: "staff_resolved",
    source: "staff_resolved",
    verification_status: "staff_reviewed",
    attested_at: existing?.attested_at ?? nowIso,
    locked_at: nowIso,
    legacy_sources: existing?.legacy_sources ?? {},
    conflict_reason: null,
    resolved_by: staffUserId,
    resolved_at: nowIso,
    resolution_note: cleanReason,
  });

  await store.appendAuditLog({
    user_id: targetUserId,
    actor_user_id: staffUserId,
    action: "staff_resolved",
    previous_status: existing?.status ?? null,
    new_status: "staff_resolved",
    source: "staff_admin",
    reason: cleanReason,
    metadata: { is_adult_after_resolution: validated.isAdult },
  });

  // Keep legacy stores aligned with staff decision
  await store.syncLegacyJapaDob(targetUserId, validated.normalized, "staff_resolved");
  if (validated.isAdult) {
    await store.syncLegacyConnectionsDob(targetUserId, validated.normalized, "manual");
  }

  return { ok: true, status: deriveAgeStatusFromRow(targetUserId, saved, now) };
}

/**
 * Ensures an adult's central DOB is mirrored to `japa_players.date_of_birth`
 * when their JAPA row is created or loaded so `japa_characters_own` RLS passes seamlessly.
 */
export async function syncCentralDobToLegacyJapa(
  userId: string,
  opts?: { store?: AgeServiceStore },
): Promise<void> {
  const store = resolveStore(opts?.store);
  const row = await store.getCanonicalRow(userId);
  let dob = row && row.status !== "conflict_pending_review" ? row.date_of_birth : null;
  if (!dob && !row) {
    const legacy = await store.getLegacyDobs(userId);
    if (legacy.connectionsDob && !legacy.japaDob) {
      dob = legacy.connectionsDob;
    }
  }
  if (!dob) return;
  await store.syncLegacyJapaDob(userId, dob, "central_reconciled");
}

/**
 * Ensures an adult's central DOB is mirrored to `connections_private_dob`
 * during Connections activation so existing Connections services & SQL triggers stay aligned.
 */
export async function syncCentralDobToLegacyConnections(
  userId: string,
  opts?: { store?: AgeServiceStore },
): Promise<string | null> {
  const store = resolveStore(opts?.store);
  const row = await store.getCanonicalRow(userId);
  if (!row || row.status === "conflict_pending_review" || !row.date_of_birth) return null;
  const age = computeAgeYearsUtc(row.date_of_birth);
  if (age === null || age < TRC_ADULT_AGE_YEARS) return null;
  await store.syncLegacyConnectionsDob(
    userId,
    row.date_of_birth,
    row.source === "staff_resolved" ? "manual" : "self_declared",
  );
  return row.date_of_birth;
}

/** Internal helper returning raw DOB ONLY for trusted server-side services (e.g. Connections age computation). */
export async function getServerCanonicalDob(
  userId: string,
  opts?: { store?: AgeServiceStore; now?: Date },
): Promise<{ dob: string | null; status: AccountAgeStatus }> {
  const store = resolveStore(opts?.store);
  const status = await reconcileLegacyAgeRecords(userId, opts);
  if (status.state === "conflict_pending_review" || !status.attested) {
    return { dob: null, status };
  }
  const row = await store.getCanonicalRow(userId);
  return { dob: row?.date_of_birth ?? null, status };
}
