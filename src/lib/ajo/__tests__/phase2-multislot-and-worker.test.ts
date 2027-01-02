import { beforeEach, describe, expect, it } from "vitest";
import { createIsolatedAjoTestHarness } from "../testing/memory-deps";
import {
  computeLagosCalendarDueAtIso,
  evaluateLagosPayoutWindow,
} from "../rules";
import {
  ContributionFrequency,
  RoomRecruitmentStatus,
} from "../types";
import { runAjoCollectionSweep, runAjoPayoutReleaseSweep } from "../worker";

describe("TRC Ajo Phase 2 — Multi-Slot Service, Exact-Slot Cancel, Lagos Calendar & Payout Worker", () => {
  beforeEach(() => {
    process.env.TRC_AJO_ENABLED = "1";
    process.env.TRC_AJO_REAL_VALUE = "1";
  });

  it("allows one account to own multiple slots, replays exact retries, cancels exact slot, and computes account totals", async () => {
    const h = createIsolatedAjoTestHarness({
      "usr-1": 100000,
      "usr-2": 100000,
      "usr-3": 100000,
    });
    ["usr-1", "usr-2", "usr-3"].forEach((id) => h.makeUser(id));
    const { room } = await h.service.createRoom({
      creatorUserId: "usr-1",
      name: "Multi-Slot Circle",
      description: "Test multi-slot ownership",
      category: "Monthly Savers",
      contributionAmountCoins: 10000,
      frequency: ContributionFrequency.MONTHLY,
      maxParticipants: 3,
    });

    const bal0 = (await h.ledger.getWalletSummary("usr-1")).availableCoins;

    // Slot 1
    const r1 = await h.service.expressInterest({
      roomId: room.id,
      userId: "usr-1",
      recurringDebitAuthorized: true,
      idempotencyKey: "slot-key-1",
      nowIso: "2027-01-31T13:30:00.000Z",
    });
    expect(r1.ok).toBe(true);
    expect(r1.slotId).toBeTruthy();

    // Exact retry returns original reservation & slot, zero extra debit
    const r1Retry = await h.service.expressInterest({
      roomId: room.id,
      userId: "usr-1",
      recurringDebitAuthorized: true,
      idempotencyKey: "slot-key-1",
      nowIso: "2027-01-31T13:30:05.000Z",
    });
    expect(r1Retry.replayed).toBe(true);
    expect(r1Retry.slotId).toBe(r1.slotId);
    expect((await h.ledger.getWalletSummary("usr-1")).availableCoins).toBe(bal0 - 10000);

    // Deliberate second slot with fresh key
    const r2 = await h.service.expressInterest({
      roomId: room.id,
      userId: "usr-1",
      recurringDebitAuthorized: true,
      idempotencyKey: "slot-key-2",
      nowIso: "2027-01-31T13:31:00.000Z",
    });
    expect(r2.ok).toBe(true);
    expect(r2.replayed).toBe(false);
    expect(r2.slotId).not.toBe(r1.slotId);
    expect((await h.ledger.getWalletSummary("usr-1")).availableCoins).toBe(bal0 - 20000);

    // Ambiguous cancel without reservationId/slotId MUST be rejected when user holds 2 holds
    await expect(
      h.service.cancelReservation({ roomId: room.id, userId: "usr-1" })
    ).rejects.toMatchObject({ code: "SLOT_OR_RESERVATION_ID_REQUIRED" });

    // Exact-slot cancellation refunds ONLY slot 1
    const cancelRes = await h.service.cancelReservation({
      roomId: room.id,
      userId: "usr-1",
      reservationId: r1.reservationId,
      slotId: r1.slotId ?? undefined,
    });
    expect(cancelRes.ok).toBe(true);
    expect(cancelRes.slotId).toBe(r1.slotId);
    expect((await h.ledger.getWalletSummary("usr-1")).availableCoins).toBe(bal0 - 10000);

    // Re-reserve slot 1b for usr-1 and slot 3 for usr-2 -> locks cycle!
    await h.service.expressInterest({
      roomId: room.id,
      userId: "usr-1",
      recurringDebitAuthorized: true,
      idempotencyKey: "slot-key-1b",
      nowIso: "2027-01-31T13:32:00.000Z",
    });
    const r3 = await h.service.expressInterest({
      roomId: room.id,
      userId: "usr-2",
      recurringDebitAuthorized: true,
      idempotencyKey: "slot-key-3",
      nowIso: "2027-01-31T13:33:00.000Z",
    });
    expect(r3.locked).toBe(true);

    const detail = await h.service.getRoomDetails(room.id, "usr-1");
    expect(detail.room.recruitmentStatus).toBe(RoomRecruitmentStatus.LOCKED_ACTIVE);
    expect(detail.accountTotals?.ownedSlotCount).toBe(2);
    expect(detail.accountTotals?.totalContributionPerRoundCoins).toBe(20000);
    expect(detail.payoutEntitlements?.length).toBe(2);
  });

  it("enforces Africa/Lagos monthly date anchoring and [00:00, 03:00) payout sweep without double credits", async () => {
    // Jan 31, 2027 14:37 Lagos (= 13:37Z) -> Jan 31, Feb 28 (non-leap), Mar 31 (original anchor!)
    const m0 = computeLagosCalendarDueAtIso({
      anchorIso: "2027-01-31T13:37:00.000Z",
      frequency: ContributionFrequency.MONTHLY,
      periodNumber: 0,
    });
    const m1 = computeLagosCalendarDueAtIso({
      anchorIso: "2027-01-31T13:37:00.000Z",
      frequency: ContributionFrequency.MONTHLY,
      periodNumber: 1,
    });
    const m2 = computeLagosCalendarDueAtIso({
      anchorIso: "2027-01-31T13:37:00.000Z",
      frequency: ContributionFrequency.MONTHLY,
      periodNumber: 2,
    });
    expect(m0.dueLocalDate).toBe("2027-01-31");
    expect(m1.dueLocalDate).toBe("2027-02-28");
    expect(m2.dueLocalDate).toBe("2027-03-31");

    // Leap year Feb 29, 2028
    const leap = computeLagosCalendarDueAtIso({
      anchorIso: "2028-01-31T23:30:00.000Z", // 00:30 Feb 1 Lagos!
      frequency: ContributionFrequency.MONTHLY,
      periodNumber: 0,
    });
    expect(leap.dueLocalDate).toBe("2028-02-01");

    expect(evaluateLagosPayoutWindow("2027-01-31", "2027-01-30T22:59:59.000Z")).toBe("BEFORE_WINDOW");
    expect(evaluateLagosPayoutWindow("2027-01-31", "2027-01-30T23:00:00.000Z")).toBe("IN_WINDOW");
    expect(evaluateLagosPayoutWindow("2027-01-31", "2027-01-31T01:59:59.000Z")).toBe("IN_WINDOW");
    expect(evaluateLagosPayoutWindow("2027-01-31", "2027-01-31T02:00:00.000Z")).toBe("MISSED_WINDOW");

    // Run separate collection vs payout sweeps
    const h = createIsolatedAjoTestHarness({
      "usr-1": 100000,
      "usr-2": 100000,
      "usr-3": 100000,
    });
    ["usr-1", "usr-2", "usr-3"].forEach((id) => h.makeUser(id));
    const { room } = await h.service.createRoom({
      creatorUserId: "usr-1",
      name: "Sweep Window Circle",
      description: "Lagos window test",
      category: "Weekly Savers",
      contributionAmountCoins: 5000,
      frequency: ContributionFrequency.WEEKLY,
      maxParticipants: 3,
    });
    await h.service.expressInterest({
      roomId: room.id,
      userId: "usr-1",
      recurringDebitAuthorized: true,
      idempotencyKey: "sw-1",
      nowIso: "2027-02-01T10:00:00+01:00",
    });
    await h.service.expressInterest({
      roomId: room.id,
      userId: "usr-2",
      recurringDebitAuthorized: true,
      idempotencyKey: "sw-2",
      nowIso: "2027-02-01T10:05:00+01:00",
    });
    await h.service.expressInterest({
      roomId: room.id,
      userId: "usr-3",
      recurringDebitAuthorized: true,
      idempotencyKey: "sw-3",
      nowIso: "2027-02-01T10:10:00+01:00",
    });

    // Separate collection sweep and payout release sweep record distinct sweepKind
    const colRun = await runAjoCollectionSweep(h.service, {
      asOfIso: "2027-02-01T01:00:00+01:00",
      overrideLiveFlagForTest: true,
    });
    expect(colRun.sweepKind).toBe("COLLECTION");

    const payRun1 = await runAjoPayoutReleaseSweep(h.service, {
      asOfIso: "2027-02-01T01:30:00+01:00",
      overrideLiveFlagForTest: true,
    });
    expect(payRun1.sweepKind).toBe("PAYOUT_RELEASE");
    expect(payRun1.entitlementsReleased).toBe(1);

    // Retry inside same window MUST NOT release again
    const payRun2 = await runAjoPayoutReleaseSweep(h.service, {
      asOfIso: "2027-02-01T02:00:00+01:00",
      overrideLiveFlagForTest: true,
    });
    expect(payRun2.entitlementsReleased).toBe(0);
  });
});
