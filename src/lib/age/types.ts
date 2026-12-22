/**
 * Canonical TRC Account-Level Age Attestation Types.
 *
 * Raw `dateOfBirth` is NEVER returned to public/client APIs; only safe derived
 * eligibility status (`unattested`, `adult`, `underage`, `conflict_pending_review`)
 * and optional computed `ageYears` for the account owner are exposed.
 */

export const TRC_ADULT_AGE_YEARS = 18;
export const TRC_MAX_PLAUSIBLE_AGE_YEARS = 120;

export type AgeEligibilityState =
  | "unattested"
  | "adult"
  | "underage"
  | "conflict_pending_review";

export type CanonicalAgeRecordStatus =
  | "attested"
  | "conflict_pending_review"
  | "staff_resolved";

export type CanonicalAgeSource =
  | "self_declared"
  | "migrated_connections"
  | "migrated_japa"
  | "migrated_both_matched"
  | "didit"
  | "staff_resolved";

export type CanonicalAgeVerificationStatus =
  | "unverified"
  | "self_declared"
  | "staff_reviewed"
  | "provider_verified";

/** Safe account age status returned to callers and UI — NEVER includes raw dateOfBirth. */
export interface AccountAgeStatus {
  userId: string;
  state: AgeEligibilityState;
  attested: boolean;
  isAdult: boolean;
  requiresReconciliation: boolean;
  ageYears: number | null;
  source: CanonicalAgeSource | null;
  verificationStatus: CanonicalAgeVerificationStatus | null;
  lockedAt: string | null;
}

/** Internal server-only record including dateOfBirth for age calculation & syncing. */
export interface CanonicalAgeRow {
  user_id: string;
  date_of_birth: string | null;
  /** Timestamp of an explicit 18+ click-through declaration where exact DOB is not needed. */
  adult_declaration_at?: string | null;
  status: CanonicalAgeRecordStatus;
  source: CanonicalAgeSource;
  verification_status: CanonicalAgeVerificationStatus;
  attested_at: string;
  locked_at: string;
  legacy_sources: Record<string, unknown>;
  conflict_reason: string | null;
  resolved_by: string | null;
  resolved_at: string | null;
  resolution_note: string | null;
  updated_at: string;
}

export interface LegacyDobSnapshot {
  connectionsDob: string | null;
  connectionsLockedAt: string | null;
  japaDob: string | null;
  japaAttestedAt: string | null;
  hasJapaPlayerRow: boolean;
}

export type AdultRequirementResult =
  | { ok: true; status: AccountAgeStatus }
  | {
      ok: false;
      httpStatus: 403;
      code: "AGE_REQUIRED" | "UNDERAGE" | "AGE_CONFLICT_PENDING_REVIEW";
      message: string;
      status: AccountAgeStatus;
    };

export type RecordAgeAttestationResult =
  | { ok: true; status: AccountAgeStatus; created: boolean }
  | {
      ok: false;
      httpStatus: 400 | 403 | 409;
      code:
        | "INVALID_DOB"
        | "UNDERAGE"
        | "AGE_LOCKED"
        | "AGE_CONFLICT_PENDING_REVIEW";
      message: string;
      status?: AccountAgeStatus;
    };

export type StaffResolveAgeResult =
  | { ok: true; status: AccountAgeStatus }
  | {
      ok: false;
      httpStatus: 400 | 403 | 404;
      code: "INVALID_DOB" | "INVALID_REASON" | "SELF_RESOLUTION_FORBIDDEN" | "USER_NOT_FOUND";
      message: string;
    };

export interface AgeServiceStore {
  getCanonicalRow(userId: string): Promise<CanonicalAgeRow | null>;
  getLegacyDobs(userId: string): Promise<LegacyDobSnapshot>;
  upsertCanonicalRow(row: {
    user_id: string;
    date_of_birth: string | null;
    adult_declaration_at?: string | null;
    status: CanonicalAgeRecordStatus;
    source: CanonicalAgeSource;
    verification_status: CanonicalAgeVerificationStatus;
    attested_at: string;
    locked_at: string;
    legacy_sources: Record<string, unknown>;
    conflict_reason?: string | null;
    resolved_by?: string | null;
    resolved_at?: string | null;
    resolution_note?: string | null;
  }): Promise<CanonicalAgeRow>;
  appendAuditLog(entry: {
    user_id: string;
    actor_user_id?: string | null;
    action:
      | "self_attested"
      | "self_attested_underage"
      | "migrated_legacy"
      | "conflict_detected"
      | "staff_resolved";
    previous_status?: string | null;
    new_status: string;
    source: string;
    reason?: string | null;
    metadata?: Record<string, unknown>;
  }): Promise<void>;
  syncLegacyJapaDob(userId: string, dateOfBirth: string, verifiedBy: string): Promise<void>;
  syncLegacyConnectionsDob(userId: string, dateOfBirth: string, source: "self_declared" | "didit" | "manual"): Promise<void>;
  listConflictRows(limit?: number): Promise<CanonicalAgeRow[]>;
  userExists(userId: string): Promise<boolean>;
}
