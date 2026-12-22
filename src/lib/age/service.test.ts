import { describe, expect, it } from "vitest";
import {
  computeAgeYearsUtc,
  createSupabaseAgeStore,
  getAccountAgeStatus,
  getServerCanonicalDob,
  hasAgeAttestation,
  isAccountAdult,
  isMissingRelationError,
  recordAgeAttestation,
  recordAdultSelfDeclaration,
  reconcileLegacyAgeRecords,
  requireAdultAccount,
  resolveAgeConflictByStaff,
} from "./service";
import type { AgeServiceStore, CanonicalAgeRow, LegacyDobSnapshot } from "./types";

function makeMemoryAgeStore(initial?: {
  canonical?: CanonicalAgeRow | null;
  legacy?: Partial<LegacyDobSnapshot>;
  users?: string[];
}) {
  let canonical: CanonicalAgeRow | null = initial?.canonical ? structuredClone(initial.canonical) : null;
  const legacy: LegacyDobSnapshot = {
    connectionsDob: initial?.legacy?.connectionsDob ?? null,
    connectionsLockedAt: initial?.legacy?.connectionsLockedAt ?? null,
    japaDob: initial?.legacy?.japaDob ?? null,
    japaAttestedAt: initial?.legacy?.japaAttestedAt ?? null,
    hasJapaPlayerRow: initial?.legacy?.hasJapaPlayerRow ?? false,
  };
  const validUsers = new Set(initial?.users ?? ["user-1", "staff-1"]);
  const auditLogs: Array<Record<string, unknown>> = [];

  const store: AgeServiceStore = {
    async getCanonicalRow() {
      return canonical ? structuredClone(canonical) : null;
    },
    async getLegacyDobs() {
      return structuredClone(legacy);
    },
    async upsertCanonicalRow(row) {
      canonical = {
        ...row,
        conflict_reason: row.conflict_reason ?? null,
        resolved_by: row.resolved_by ?? null,
        resolved_at: row.resolved_at ?? null,
        resolution_note: row.resolution_note ?? null,
        updated_at: new Date("2026-12-19T12:00:00.000Z").toISOString(),
      };
      return structuredClone(canonical);
    },
    async appendAuditLog(entry) {
      auditLogs.push({ ...entry });
    },
    async syncLegacyJapaDob(_userId, dateOfBirth, _verifiedBy) {
      if (legacy.hasJapaPlayerRow) {
        legacy.japaDob = dateOfBirth;
        legacy.japaAttestedAt = legacy.japaAttestedAt ?? new Date("2026-12-19T12:00:00.000Z").toISOString();
      }
    },
    async syncLegacyConnectionsDob(_userId, dateOfBirth) {
      const age = computeAgeYearsUtc(dateOfBirth, new Date("2026-12-19T12:00:00.000Z"));
      if (age !== null && age >= 18) {
        legacy.connectionsDob = dateOfBirth;
        legacy.connectionsLockedAt = legacy.connectionsLockedAt ?? new Date("2026-12-19T12:00:00.000Z").toISOString();
      }
    },
    async listConflictRows() {
      return canonical?.status === "conflict_pending_review" ? [structuredClone(canonical)] : [];
    },
    async userExists(userId) {
      return validUsers.has(userId);
    },
  };

  return { store, getCanonical: () => canonical, getLegacy: () => legacy, auditLogs };
}

const NOW = new Date("2026-12-19T12:00:00.000Z");

describe("TRC Central Account Age Attestation Service", () => {
  it("treats a new user with no legacy DOBs as unattested and blocks adult features safely", async () => {
    const { store } = makeMemoryAgeStore();
    const st = await getAccountAgeStatus("user-1", { store, now: NOW });
    expect(st.state).toBe("unattested");
    expect(st.attested).toBe(false);
    expect(st.isAdult).toBe(false);
    expect("date_of_birth" in (st as unknown as Record<string, unknown>)).toBe(false);

    expect(await hasAgeAttestation("user-1", { store, now: NOW })).toBe(false);
    expect(await isAccountAdult("user-1", { store, now: NOW })).toBe(false);

    const gate = await requireAdultAccount("user-1", "japa", { store, now: NOW });
    expect(gate.ok).toBe(false);
    if (!gate.ok) {
      expect(gate.code).toBe("AGE_REQUIRED");
      expect(gate.httpStatus).toBe(403);
    }
  });

  it("stores a one-click 18+ declaration for threshold-only features without inventing a DOB", async () => {
    const { store, getCanonical, auditLogs } = makeMemoryAgeStore();

    const res = await recordAdultSelfDeclaration("user-1", "giveaway", { store, now: NOW });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.created).toBe(true);
      expect(res.status.state).toBe("adult");
      expect(res.status.isAdult).toBe(true);
      expect(res.status.ageYears).toBeNull();
      expect("date_of_birth" in (res.status as unknown as Record<string, unknown>)).toBe(false);
    }
    expect(getCanonical()?.date_of_birth).toBeNull();
    expect(getCanonical()?.adult_declaration_at).toBe(NOW.toISOString());
    expect(auditLogs.at(-1)?.action).toBe("self_attested");
    expect((await requireAdultAccount("user-1", "raffle", { store, now: NOW })).ok).toBe(true);

    const connectionGate = await requireAdultAccount("user-1", "connections", { store, now: NOW });
    expect(connectionGate.ok).toBe(false);
    if (!connectionGate.ok) expect(connectionGate.code).toBe("AGE_REQUIRED");

    const japaGate = await requireAdultAccount("user-1", "japa", { store, now: NOW });
    expect(japaGate.ok).toBe(false);
    if (!japaGate.ok) expect(japaGate.code).toBe("AGE_REQUIRED");

    // Completing a DOB later is allowed once; exact-age features then work as normal.
    const dob = await recordAgeAttestation("user-1", "1999-05-14", "connections", {
      store,
      now: NOW,
      syncConnectionsTable: true,
    });
    expect(dob.ok).toBe(true);
    if (dob.ok) {
      expect(dob.status.state).toBe("adult");
      expect(dob.status.ageYears).toBe(27);
    }
    expect(getCanonical()?.date_of_birth).toBe("1999-05-14");
  });

  it("does not let an existing underage or conflicting account self-declare into adult-only access", async () => {
    const minor = makeMemoryAgeStore({
      legacy: { japaDob: "2010-08-01", hasJapaPlayerRow: true },
    });
    const result = await recordAdultSelfDeclaration("user-1", "giveaway", {
      store: minor.store,
      now: NOW,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.code).toBe("UNDERAGE");
    expect(minor.getCanonical()?.adult_declaration_at).toBeUndefined();

    const conflict = makeMemoryAgeStore({
      legacy: {
        connectionsDob: "1994-06-20",
        japaDob: "2010-06-20",
        hasJapaPlayerRow: true,
      },
    });
    const conflictResult = await recordAdultSelfDeclaration("user-1", "giveaway", {
      store: conflict.store,
      now: NOW,
    });
    expect(conflictResult.ok).toBe(false);
    if (!conflictResult.ok) expect(conflictResult.code).toBe("AGE_CONFLICT_PENDING_REVIEW");
  });

  it("records adult DOB once via JAPA and reuses it across Connections & Raffle without re-prompting", async () => {
    const { store, getLegacy } = makeMemoryAgeStore({ legacy: { hasJapaPlayerRow: true } });

    const res = await recordAgeAttestation("user-1", "1996-05-14", "japa", { store, now: NOW });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.created).toBe(true);
      expect(res.status.state).toBe("adult");
      expect(res.status.isAdult).toBe(true);
      expect("date_of_birth" in (res.status as unknown as Record<string, unknown>)).toBe(false);
    }
    expect(getLegacy().japaDob).toBe("1996-05-14");

    // Connections and Raffle immediately see the account as attested 18+
    expect((await requireAdultAccount("user-1", "connections", { store, now: NOW })).ok).toBe(true);
    expect((await requireAdultAccount("user-1", "raffle", { store, now: NOW })).ok).toBe(true);

    // Same DOB confirmed again is idempotent; different DOB is locked with 409 AGE_LOCKED
    const sameAgain = await recordAgeAttestation("user-1", "1996-05-14", "connections", { store, now: NOW });
    expect(sameAgain.ok).toBe(true);
    if (sameAgain.ok) expect(sameAgain.created).toBe(false);

    const overwrite = await recordAgeAttestation("user-1", "1990-01-01", "connections", { store, now: NOW });
    expect(overwrite.ok).toBe(false);
    if (!overwrite.ok) {
      expect(overwrite.code).toBe("AGE_LOCKED");
      expect(overwrite.httpStatus).toBe(409);
    }
  });

  it("locks underage declarations globally so a minor cannot retry with an older DOB elsewhere", async () => {
    const { store, getLegacy, auditLogs } = makeMemoryAgeStore({ legacy: { hasJapaPlayerRow: true } });

    const minorRes = await recordAgeAttestation("user-1", "2010-08-01", "connections", { store, now: NOW });
    expect(minorRes.ok).toBe(false);
    if (!minorRes.ok) {
      expect(minorRes.code).toBe("UNDERAGE");
      expect(minorRes.httpStatus).toBe(403);
      expect(minorRes.status?.attested).toBe(true);
      expect(minorRes.status?.isAdult).toBe(false);
    }
    // Never mirrors an underage DOB into connections_private_dob (which has a 18+ DB check)
    expect(getLegacy().connectionsDob).toBeNull();
    expect(auditLogs.at(-1)?.action).toBe("self_attested_underage");

    // Trying JAPA or Raffle later stays blocked
    const japaGate = await requireAdultAccount("user-1", "japa", { store, now: NOW });
    expect(japaGate.ok).toBe(false);
    if (!japaGate.ok) expect(japaGate.code).toBe("UNDERAGE");

    const raffleGate = await requireAdultAccount("user-1", "raffle", { store, now: NOW });
    expect(raffleGate.ok).toBe(false);
    if (!raffleGate.ok) expect(raffleGate.code).toBe("UNDERAGE");

    // Retrying with an adult DOB fails with AGE_LOCKED
    const retryAdult = await recordAgeAttestation("user-1", "1995-02-02", "japa", { store, now: NOW });
    expect(retryAdult.ok).toBe(false);
    if (!retryAdult.ok) expect(retryAdult.code).toBe("AGE_LOCKED");
  });

  it("reconciles single legacy DOBs automatically (adult Connections DOB & underage JAPA DOB)", async () => {
    const connOnly = makeMemoryAgeStore({
      legacy: { connectionsDob: "1992-04-10", connectionsLockedAt: "2026-01-01T00:00:00.000Z", hasJapaPlayerRow: true },
    });
    const stConn = await reconcileLegacyAgeRecords("user-1", { store: connOnly.store, now: NOW });
    expect(stConn.state).toBe("adult");
    expect(stConn.source).toBe("migrated_connections");
    expect(connOnly.getLegacy().japaDob).toBe("1992-04-10");

    const japaMinor = makeMemoryAgeStore({
      legacy: { japaDob: "2011-03-15", japaAttestedAt: "2026-02-01T00:00:00.000Z", hasJapaPlayerRow: true },
    });
    const stMinor = await reconcileLegacyAgeRecords("user-1", { store: japaMinor.store, now: NOW });
    expect(stMinor.state).toBe("underage");
    expect(stMinor.isAdult).toBe(false);
    expect(stMinor.source).toBe("migrated_japa");
  });

  it("flags conflicting legacy DOBs for staff review without picking the adult date, and enforces audited staff resolution", async () => {
    const { store, getCanonical, getLegacy, auditLogs } = makeMemoryAgeStore({
      legacy: {
        connectionsDob: "1994-06-20",
        japaDob: "2010-06-20",
        hasJapaPlayerRow: true,
      },
    });

    const st = await reconcileLegacyAgeRecords("user-1", { store, now: NOW });
    expect(st.state).toBe("conflict_pending_review");
    expect(st.requiresReconciliation).toBe(true);
    expect(st.isAdult).toBe(false);
    expect(getCanonical()?.date_of_birth).toBeNull();

    // All adult features stay blocked
    const gate = await requireAdultAccount("user-1", "connections", { store, now: NOW });
    expect(gate.ok).toBe(false);
    if (!gate.ok) expect(gate.code).toBe("AGE_CONFLICT_PENDING_REVIEW");

    // Raw server DOB returns null while conflicted
    expect((await getServerCanonicalDob("user-1", { store, now: NOW })).dob).toBeNull();

    // Self-resolution is strictly forbidden
    const selfResolve = await resolveAgeConflictByStaff("user-1", "user-1", "1994-06-20", "Verified ID card", { store, now: NOW });
    expect(selfResolve.ok).toBe(false);
    if (!selfResolve.ok) expect(selfResolve.code).toBe("SELF_RESOLUTION_FORBIDDEN");

    // Staff must give an audit reason >= 6 chars
    const badReason = await resolveAgeConflictByStaff("staff-1", "user-1", "1994-06-20", "ok", { store, now: NOW });
    expect(badReason.ok).toBe(false);
    if (!badReason.ok) expect(badReason.code).toBe("INVALID_REASON");

    // Valid staff resolution unlocks and aligns legacy tables
    const resolved = await resolveAgeConflictByStaff(
      "staff-1",
      "user-1",
      "1994-06-20",
      "Verified government passport against support ticket #104",
      { store, now: NOW },
    );
    expect(resolved.ok).toBe(true);
    if (resolved.ok) {
      expect(resolved.status.state).toBe("adult");
      expect(resolved.status.source).toBe("staff_resolved");
      expect(resolved.status.requiresReconciliation).toBe(false);
    }
    expect(getLegacy().japaDob).toBe("1994-06-20");
    expect(getLegacy().connectionsDob).toBe("1994-06-20");
    expect(auditLogs.at(-1)?.action).toBe("staff_resolved");
    expect(auditLogs.at(-1)?.actor_user_id).toBe("staff-1");
  });

  it("gracefully degrades on PostgREST PGRST205 / Postgres 42P01 when central table migration is not yet applied", async () => {
    expect(isMissingRelationError({ code: "PGRST205", message: "schema cache miss" })).toBe(true);
    expect(isMissingRelationError({ code: "42P01" })).toBe(true);
    expect(isMissingRelationError({ code: "23505" })).toBe(false);

    const mockSvc = {
      from(table: string) {
        if (table === "trc_account_age_attestations" || table === "trc_account_age_audit_logs") {
          const pgrstErr = { code: "PGRST205", message: `Could not find the table 'public.${table}' in the schema cache` };
          const chain = {
            select: () => chain,
            eq: () => chain,
            order: () => chain,
            limit: async () => ({ data: null, error: pgrstErr }),
            maybeSingle: async () => ({ data: null, error: pgrstErr }),
            single: async () => ({ data: null, error: pgrstErr }),
            upsert: () => chain,
            insert: async () => ({ data: null, error: pgrstErr }),
          };
          return chain;
        }
        if (table === "connections_private_dob") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: { date_of_birth: "1993-02-14", locked_at: "2026-01-01T00:00:00.000Z" },
                  error: null,
                }),
              }),
            }),
          };
        }
        return {
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: null, error: null }),
            }),
          }),
        };
      },
    };

    const store = createSupabaseAgeStore(mockSvc as never);
    const st = await getAccountAgeStatus("user-1", { store, now: NOW });
    expect(st.state).toBe("adult");
    expect(st.isAdult).toBe(true);
    expect(st.source).toBe("migrated_connections");
  });
});
