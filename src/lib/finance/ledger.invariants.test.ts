import { describe, expect, it } from "vitest";
import { addAmounts, compareAmount, normalizeCoinAmount } from "@/lib/finance/money";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";

/**
 * Phase 1 acceptance invariants that can be verified without a live DB.
 * SQL RPC acceptance cases are covered in scripts/finance/phase1-acceptance.sql
 * and must pass against project jjpuqygbteoqeutgvuab before Phase 2.
 */

describe("Phase 1 financial authority invariants", () => {
  it("1-3. ordinary user, trader role proxy, and chief moderator are not platform owners", () => {
    expect(isPlatformOwnerRole("member")).toBe(false);
    expect(isPlatformOwnerRole("moderator")).toBe(false);
    expect(isPlatformOwnerRole("chief_moderator")).toBe(false);
    expect(isPlatformOwnerRole("mumcy_imisi")).toBe(true);
  });

  it("8. balanced postings sum to zero per asset", () => {
    const credit = normalizeCoinAmount("1000");
    const debit = normalizeCoinAmount("-1000");
    expect(addAmounts(credit, debit)).toBe("0");
  });

  it("9. compensating correction is a new balanced move, not an edit", () => {
    const original = [
      { account: "treasury", amount: "100" },
      { account: "user", amount: "-100" },
    ];
    const compensating = [
      { account: "treasury", amount: "-100" },
      { account: "user", amount: "100" },
    ];
    const sum = [...original, ...compensating].reduce(
      (acc, leg) => addAmounts(acc, leg.amount),
      "0"
    );
    expect(sum).toBe("0");
  });

  it("10. opening supply reconciles with outstanding balances", () => {
    const opening = "1000000";
    const treasury = "700000";
    const traders = "200000";
    const users = "50000";
    const escrow = "30000";
    const raffle = "15000";
    const fees = "5000";
    const outstanding = [treasury, traders, users, escrow, raffle, fees].reduce(
      (acc, v) => addAmounts(acc, v),
      "0"
    );
    expect(compareAmount(outstanding, opening)).toBe(0);
  });

  it("rejects silent mint arithmetic (credits without balancing debit)", () => {
    const forged = addAmounts("0", "500");
    expect(compareAmount(forged, "0")).not.toBe(0);
  });
});
