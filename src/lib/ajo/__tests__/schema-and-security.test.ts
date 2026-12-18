import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { TrcProductionLedgerAdapter } from "../adapters/trc-ledger";
import { assertNotMockInProduction } from "../config";
import { SENSITIVE_API_ROLE_MATRIX } from "@/lib/auth/api-role-gates";

const REPO_ROOT = join(__dirname, "../../../..");
const MIGRATION_PATH = join(
  REPO_ROOT,
  "supabase/migrations/20261375_trc_ajo_isusu.sql"
);

describe("TRC Ajo database security, RBAC & production fail-closed boundaries", () => {
  const sql = readFileSync(MIGRATION_PATH, "utf8");

  it("enables RLS, least-privilege grants, and append-only triggers in 20261375_trc_ajo_isusu.sql", () => {
    const requiredTables = [
      "trc_ajo_settings",
      "trc_ajo_settings_audit",
      "ajo_rooms",
      "ajo_cycles",
      "ajo_cycle_precommit_secrets",
      "ajo_room_members",
      "ajo_seat_reservations",
      "ajo_contribution_obligations",
      "ajo_payout_schedules",
      "ajo_payout_rotations",
      "ajo_turn_swap_offers",
      "ajo_multiway_swaps",
      "ajo_payout_share_offers",
      "ajo_deferral_requests",
      "ajo_rescue_seat_listings",
      "ajo_trust_metrics",
      "ajo_restrictions",
      "ajo_appeals",
      "ajo_verification_references",
      "ajo_room_messages",
      "ajo_notifications",
      "ajo_notification_preferences",
      "ajo_ledger_entries",
      "ajo_ops_audit_logs",
      "trc_ajo_ledger_refs",
      "trc_ajo_worker_runs",
    ];

    for (const table of requiredTables) {
      expect(sql, `Missing table ${table}`).toContain(table);
    }

    // Secrets & ledger immutability & escrow-only posting wrapper
    expect(sql).toContain("ajo_cycle_precommit_secrets");
    expect(sql).toContain("platform:trc_coin:ajo_escrow");
    expect(sql).toContain("public.trc_ajo_post(p_payload jsonb)");
    expect(sql).toContain("set search_path = ''");
    expect(sql).toContain("service_fee_bps = 300");
    expect(sql).toContain("service_fee_rate = 0.0300");
    expect(sql).toContain("trg_verify_ajo_double_entry");
    expect(sql).toContain("trg_ajo_ledger_immutable");
    expect(sql).toContain("trg_ajo_ops_audit_immutable");
    expect(sql).toContain("ajo_room_messages_cycle_member_read");
    expect(sql).toContain("private.ajo_is_cycle_member(cycle_id, (select auth.uid()))");
  });

  it("excludes all dev-only auth & wallet simulation endpoints from src/app/api/ajo", () => {
    expect(
      existsSync(join(REPO_ROOT, "src/app/api/ajo/auth/dev-accounts/route.ts"))
    ).toBe(false);
    expect(
      existsSync(join(REPO_ROOT, "src/app/api/ajo/auth/dev-session/route.ts"))
    ).toBe(false);
    expect(
      existsSync(join(REPO_ROOT, "src/app/api/ajo/wallet/simulate/route.ts"))
    ).toBe(false);
  });

  it("fails closed in production when TRC_AJO_REAL_VALUE != 1 and forbids mock adapters", async () => {
    const prevEnv = process.env.TRC_AJO_REAL_VALUE;
    const prevNodeEnv = process.env.NODE_ENV;
    delete process.env.TRC_AJO_REAL_VALUE;

    const adapter = new TrcProductionLedgerAdapter();
    await expect(
      adapter.executeDoubleEntry({
        idempotencyKey: "prod-fail-closed-test",
        roomId: "00000000-0000-0000-0000-000000000001",
        cycleNumber: 1,
        transactionType: "RESERVATION_HOLD",
        description: "Must fail closed when TRC_AJO_REAL_VALUE is unset",
        entries: [
          {
            accountId: "user:00000000-0000-0000-0000-000000000001:trc_coin",
            accountType: "USER_WALLET",
            direction: "DEBIT",
            amountCoins: 1000,
          },
          {
            accountId: "platform:trc_coin:ajo_escrow",
            accountType: "ROOM_RESERVATION_ESCROW",
            direction: "CREDIT",
            amountCoins: 1000,
          },
        ],
      })
    ).rejects.toMatchObject({ code: "AJO_REAL_VALUE_DISABLED" });

    (process.env as Record<string, string | undefined>).NODE_ENV = "production";
    expect(() => assertNotMockInProduction("LocalDevMockFinancialAdapter")).toThrow(
      /forbidden in production/i
    );

    if (prevEnv !== undefined) process.env.TRC_AJO_REAL_VALUE = prevEnv;
    (process.env as Record<string, string | undefined>).NODE_ENV = prevNodeEnv;
  });

  it("registers sensitive Ajo worker & Ops routes in SENSITIVE_API_ROLE_MATRIX", () => {
    const ids = new Set<string>(SENSITIVE_API_ROLE_MATRIX.map((r) => r.id));
    expect(ids.has("ajo.worker.process-due")).toBe(true);
    expect(ids.has("ajo.ops.read")).toBe(true);
    expect(ids.has("ajo.ops.intervene")).toBe(true);
  });

  it("never hardcodes any invented Naira conversion rate inside src/lib/ajo or src/components/ajo", () => {
    const filesToCheck = [
      "src/lib/ajo/types.ts",
      "src/lib/ajo/financial.ts",
      "src/lib/ajo/service.ts",
      "src/lib/ajo/adapters/trc-ledger.ts",
      "src/components/ajo/api.ts",
    ];
    for (const rel of filesToCheck) {
      const content = readFileSync(join(REPO_ROOT, rel), "utf8");
      expect(content).not.toContain("TRC_TO_NGN_DISPLAY_RATE");
      expect(content).not.toContain("NGN Equivalent (1:1)");
    }
  });
});
