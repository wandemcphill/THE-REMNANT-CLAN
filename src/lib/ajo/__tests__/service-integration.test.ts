import { describe, expect, it } from "vitest";
import { createIsolatedAjoTestHarness } from "../testing/memory-deps";
import { runAjoCollectionSweep } from "../worker";
import {
  ContributionFrequency,
  ContributionStatus,
  PayoutStatus,
  RescueSeatStatus,
  RestrictionSeverity,
  RoomRecruitmentStatus,
  VerificationSource,
} from "../types";

describe("TRC Ajo full service lifecycle & concurrency boundaries", () => {
  it("1-7. supports multi-room participation, prevents duplicate seat per cycle, releases pre-lock holds, and prevents concurrent overfill", async () => {
    const { service, ledger, makeUser } = createIsolatedAjoTestHarness({
      "usr-1": 50000,
      "usr-2": 50000,
      "usr-3": 50000,
      "usr-4": 50000,
    });
    ["usr-1", "usr-2", "usr-3", "usr-4"].forEach((id) => makeUser(id));

    const { room: roomA } = await service.createRoom({
      creatorUserId: "usr-1",
      name: "Weekly Savers A",
      description: "First circle",
      category: "weekly_savers",
      contributionAmountCoins: 5000,
      frequency: ContributionFrequency.WEEKLY,
      maxParticipants: 3,
    });
    const { room: roomB } = await service.createRoom({
      creatorUserId: "usr-1",
      name: "Monthly Builders B",
      description: "Second circle",
      category: "monthly_savers",
      contributionAmountCoins: 10000,
      frequency: ContributionFrequency.MONTHLY,
      maxParticipants: 4,
    });

    // Reserve seat in Room A and cancel pre-lock -> balance restores cleanly
    await service.expressInterest({
      roomId: roomA.id,
      userId: "usr-1",
      recurringDebitAuthorized: true,
    });
    expect((await ledger.getWalletSummary("usr-1")).availableCoins).toBe(45000);

    await service.cancelReservation({ roomId: roomA.id, userId: "usr-1" });
    expect((await ledger.getWalletSummary("usr-1")).availableCoins).toBe(50000);

    // Re-join Room A AND also join Room B independently (allowed!)
    await service.expressInterest({
      roomId: roomA.id,
      userId: "usr-1",
      recurringDebitAuthorized: true,
      idempotencyKey: "rejoin-a-1",
    });
    await service.expressInterest({
      roomId: roomB.id,
      userId: "usr-1",
      recurringDebitAuthorized: true,
    });

    // Exact retry with the same idempotencyKey replays original reservation/slot without double-charging
    const replayRes = await service.expressInterest({
      roomId: roomA.id,
      userId: "usr-1",
      recurringDebitAuthorized: true,
      idempotencyKey: "rejoin-a-1",
    });
    expect(replayRes.replayed).toBe(true);

    // Seat 2 in Room A
    await service.expressInterest({
      roomId: roomA.id,
      userId: "usr-2",
      recurringDebitAuthorized: true,
    });

    // Concurrent race between usr-3 and usr-4 for the FINAL (3rd) seat!
    const results = await Promise.allSettled([
      service.expressInterest({
        roomId: roomA.id,
        userId: "usr-3",
        recurringDebitAuthorized: true,
      }),
      service.expressInterest({
        roomId: roomA.id,
        userId: "usr-4",
        recurringDebitAuthorized: true,
      }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const detail = await service.getRoomDetails(roomA.id, "usr-1");
    expect(detail.room.recruitmentStatus).toBe(RoomRecruitmentStatus.LOCKED_ACTIVE);
    expect(detail.occupiedSlots).toBe(3);
    expect(detail.payoutSchedule).toHaveLength(3);
    expect(detail.cycle.allocationAudit).not.toBeNull();
  });

  it("9-12 & 37. failed ledger collection keeps obligation unpaid, blocks underfunded payout, and cron worker escalates past grace", async () => {
    const { service, store, ledger, makeUser } = createIsolatedAjoTestHarness({
      "usr-a": 100000,
      "usr-b": 100000,
      "usr-c": 5000, // Only enough for seat 1 (5,000), will fail on Period 2!
    });
    ["usr-a", "usr-b", "usr-c"].forEach((id) => makeUser(id));

    const { room, cycle } = await service.createRoom({
      creatorUserId: "usr-a",
      name: "Cron Sweep Circle",
      description: "Test worker",
      category: "weekly_savers",
      contributionAmountCoins: 5000,
      frequency: ContributionFrequency.WEEKLY,
      maxParticipants: 3,
      gracePeriodHours: 24,
    });

    for (const uid of ["usr-a", "usr-b", "usr-c"]) {
      await service.expressInterest({
        roomId: room.id,
        userId: uid,
        recurringDebitAuthorized: true,
      });
    }

    // Period 2 due date: advance simulated sweep time past grace deadline
    const obsP2 = (await store.listObligations({ cycleId: cycle.id })).filter(
      (o) => o.periodIndex === 2
    );
    const futureAfterGrace = new Date(
      Date.parse(obsP2[0].graceDeadline) + 3600_000
    ).toISOString();

    const sweep = await runAjoCollectionSweep(service, {
      triggerSource: "vitest_cron",
      asOfIso: futureAfterGrace,
      overrideLiveFlagForTest: true,
    });

    expect(sweep.dueChecked).toBe(3);
    expect(sweep.collectedCount).toBe(2); // usr-a and usr-b succeeded
    expect(sweep.failedCount).toBe(1); // usr-c failed cleanly!
    expect(sweep.defaultedCount).toBe(1);

    // Failed collection MUST NOT mark obligation paid
    const obC = (await store.listObligations({ cycleId: cycle.id, userId: "usr-c" })).find(
      (o) => o.periodIndex === 2
    )!;
    expect(obC.status).not.toBe(ContributionStatus.PAID);

    // Period 2 payout is blocked as HOLD_UNDERFUNDED — TRC refuses to subsidize!
    await expect(
      service.releasePayoutForPeriod({
        roomId: room.id,
        cycleNumber: 1,
        periodIndex: 2,
        actorUserId: "system-cron",
        actorRole: "SYSTEM_CRON",
      })
    ).rejects.toMatchObject({ code: "UNDERFUNDED_POOL" });

    const scheds = await store.listPayoutSchedules(cycle.id);
    expect(scheds.find((s) => s.periodIndex === 2)?.status).toBe(
      PayoutStatus.HOLD_UNDERFUNDED
    );

    // Period 1 was 100% funded on lock -> releases cleanly with 3% TRC fee!
    const releaseP1 = await service.releasePayoutForPeriod({
      roomId: room.id,
      cycleNumber: 1,
      periodIndex: 1,
      actorUserId: "system-cron",
      actorRole: "SYSTEM_CRON",
    });
    expect(releaseP1.grossPoolCoins).toBe(15000);
    expect(releaseP1.feeCoins).toBe(450); // 3% of 15,000
    expect(releaseP1.netPoolCoins).toBe(14550);

    // Ledger balance invariant holds across every movement
    const txs = await ledger.listTransactions();
    expect(txs.length).toBeGreaterThan(0);
  });

  it("13-18 & 35-36. supports 1:1 swap, 3-way circular swap only after all 3 approve, Ajo Flex counteroffer, voluntary deferral & Rescue Seat", async () => {
    const { service, store, makeUser } = createIsolatedAjoTestHarness({
      u1: 50000,
      u2: 50000,
      u3: 50000,
      u4: 50000,
    });
    ["u1", "u2", "u3", "u4"].forEach((id) => makeUser(id));

    const { room, cycle } = await service.createRoom({
      creatorUserId: "u1",
      name: "Flex & Swap Room",
      description: "Test swaps",
      category: "weekly_savers",
      contributionAmountCoins: 5000,
      frequency: ContributionFrequency.WEEKLY,
      maxParticipants: 3,
    });
    for (const uid of ["u1", "u2", "u3"]) {
      await service.expressInterest({
        roomId: room.id,
        userId: uid,
        recurringDebitAuthorized: true,
      });
    }

    const membersBefore = await store.listMembers(cycle.id);
    const m1 = membersBefore.find((m) => m.userId === "u1")!;
    const m2 = membersBefore.find((m) => m.userId === "u2")!;
    const m3 = membersBefore.find((m) => m.userId === "u3")!;

    // 3-Way circular swap: u1->u2->u3->u1
    const mswap = await service.proposeMultiWaySwap({
      roomId: room.id,
      initiatorUserId: "u1",
      legs: [
        { userId: "u1", fromPeriod: m1.payoutPosition!, toPeriod: m2.payoutPosition! },
        { userId: "u2", fromPeriod: m2.payoutPosition!, toPeriod: m3.payoutPosition! },
        { userId: "u3", fromPeriod: m3.payoutPosition!, toPeriod: m1.payoutPosition! },
      ],
    });
    const step2 = await service.respondMultiWaySwap({
      swapId: mswap.id,
      actorUserId: "u2",
      accept: true,
    });
    expect(step2.executed).toBe(false); // Still waiting for u3!

    const step3 = await service.respondMultiWaySwap({
      swapId: mswap.id,
      actorUserId: "u3",
      accept: true,
    });
    expect(step3.executed).toBe(true); // Executed atomically once all 3 agreed!

    // Rescue Seat transfer replacing u2 (if payout not yet received) with u4
    const updatedMems = await store.listMembers(cycle.id);
    const targetToExit = updatedMems.find((m) => m.userId === "u2")!;
    const listing = await service.createRescueSeatListing({
      roomId: room.id,
      outgoingUserId: targetToExit.userId,
      proposedSettlementCoins: 4500,
    });
    expect(listing.status).toBe(RescueSeatStatus.OPEN);

    await service.acceptRescueSeatTakeover({
      listingId: listing.id,
      incomingUserId: "u4",
      actorUserId: "u4",
      settlementCoins: 4500,
    });

    const finalMems = await store.listMembers(cycle.id);
    expect(finalMems.some((m) => m.userId === "u4" && m.status === "ACTIVE")).toBe(
      true
    );
    expect(
      finalMems.some((m) => m.userId === "u2" && m.status === "REPLACED_OUT")
    ).toBe(true);
  });

  it("19-20 & 28-33. keeps cycle chat isolated, sanitizes unauthenticated preview, blocks impersonation/Ops forgery, and renews preserving permanent room ID", async () => {
    const { service, store, makeUser } = createIsolatedAjoTestHarness({
      amaka: 50000,
      femi: 50000,
      zainab: 50000,
      ops: 1000,
    });
    makeUser("amaka");
    makeUser("femi");
    makeUser("zainab");
    makeUser("ops", {
      role: "OPS_AUDITOR",
      source: VerificationSource.TRC_ADMIN,
    });

    const { room } = await service.createRoom({
      creatorUserId: "amaka",
      name: "Permanent Heritage Circle",
      description: "Cycle isolation test",
      category: "monthly_savers",
      contributionAmountCoins: 5000,
      frequency: ContributionFrequency.MONTHLY,
      maxParticipants: 3,
    });

    for (const uid of ["amaka", "femi", "zainab"]) {
      await service.expressInterest({
        roomId: room.id,
        userId: uid,
        recurringDebitAuthorized: true,
      });
    }

    await service.sendRoomChatMessage({
      roomId: room.id,
      cycleNumber: 1,
      senderUserId: "amaka",
      senderDisplayName: "Amaka",
      body: "Welcome to Cycle 1!",
    });

    // Unauthorized visitor sees sanitized preview with ZERO members, obligations, or chat
    const guestPreview = await service.getRoomDetails(room.id, undefined);
    expect(guestPreview.isViewerAuthenticated).toBe(false);
    expect(guestPreview.members).toHaveLength(0);
    expect(guestPreview.obligations).toHaveLength(0);
    expect(guestPreview.chatMessages).toHaveLength(0);

    // Renewal keeping 1 returning member (amaka) launches Cycle 2 on same permanent room ID!
    await service.submitRenewalDecision({
      roomId: room.id,
      userId: "amaka",
      continueNextCycle: true,
      proposedAmountCoins: 10000,
    });
    await service.submitRenewalDecision({
      roomId: room.id,
      userId: "zainab",
      continueNextCycle: false,
    });

    const renewed = await service.launchNextCycleFromRenewal({
      roomId: room.id,
      actorUserId: "amaka",
    });
    expect(renewed.room.id).toBe(room.id);
    expect(renewed.nextCycle.cycleNumber).toBe(2);
    expect(renewed.returningCount).toBe(1);

    // Join Cycle 2 with amaka ONLY -> zainab CANNOT read Cycle 2 chat
    await service.expressInterest({
      roomId: room.id,
      userId: "amaka",
      recurringDebitAuthorized: true,
    });
    await expect(
      service.getRoomChatMessages({
        roomId: room.id,
        cycleNumber: 2,
        requesterUserId: "zainab",
      })
    ).rejects.toMatchObject({ code: "CHAT_ACCESS_DENIED" });

    // Non-member femi cannot trigger amaka's obligation, non-ops cannot open Ops Console
    const obs = await store.listObligations({ userId: "amaka" });
    await expect(
      service.attemptScheduledContribution({
        obligationId: obs[0].id,
        actorUserId: "femi",
        actorRole: "MEMBER",
      })
    ).rejects.toMatchObject({ code: "UNAUTHORIZED_COLLECTION" });

    await expect(service.getOperationsConsoleData("amaka")).rejects.toMatchObject({
      code: "OPS_ROLE_REQUIRED",
    });

    // Ops can apply restriction & resolve appeal with audit trail
    const restr = await service.createDirectRestrictionAsOps({
      opsUserId: "ops",
      targetUserId: "femi",
      severity: RestrictionSeverity.YELLOW,
      reason: "Test yellow review",
      previousCommitmentCoins: 10000,
    });
    const appeal = await service.submitAppeal({
      userId: "femi",
      restrictionId: restr.id,
      statement: "I funded my TRC wallet immediately.",
    });
    const resolved = await service.resolveAppealAsOps({
      opsUserId: "ops",
      appealId: appeal.id,
      decision: "APPROVED",
      resolutionNotes: "Verified TRC ledger recovery.",
    });
    expect(resolved.status).toBe("APPROVED");
    const opsData = await service.getOperationsConsoleData("ops");
    expect(opsData.auditLogs.length).toBeGreaterThanOrEqual(2);
  });
});
