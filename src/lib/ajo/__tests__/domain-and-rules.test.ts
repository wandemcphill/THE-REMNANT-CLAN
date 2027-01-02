import { describe, expect, it } from "vitest";
import {
  calculateFlexPayoutAllocations,
  calculatePoolBreakdown,
  calculateRescueSeatOptions,
  escapeCsvCell,
  reconcileLedger,
} from "../financial";
import {
  AJO_ROTATION_ALGORITHM,
  computeRoomMaturityLevel,
  computeYellowRestrictionCeiling,
  createCyclePrecommitment,
  detectSwapConflict,
  evaluateEntryQualification,
  generateVerifiablePayoutRotation,
  generateVerifiableSlotRotation,
  normalizeToMonthlyCommitmentCoins,
  unbiasedShuffleWithSeed,
  verifyCycleRotationProof,
  verifySlotRotationProof,
} from "../rules";
import {
  ContributionFrequency,
  FlexStatus,
  RestrictionSeverity,
  RoomMaturityLevel,
  RoomRecruitmentStatus,
  SwapStatus,
  VerificationSource,
  type AjoRoom,
  type PayoutSharingAgreement,
  type PublicUserProfile,
} from "../types";

function makeBaseProfile(overrides?: Partial<PublicUserProfile>): PublicUserProfile {
  return {
    id: "usr-1",
    username: "usr1",
    displayName: "Member One",
    avatarUrl: null,
    role: "MEMBER",
    bio: "",
    locationLabel: "Lagos",
    joinedTrcAt: "2026-01-01T00:00:00.000Z",
    verification: {
      userId: "usr-1",
      verified: true,
      status: "VERIFIED",
      source: VerificationSource.TRC_DATING,
      verifiedAt: "2026-01-01T00:00:00.000Z",
      livenessChecked: true,
      voluntaryIdAttested: false,
      reusedFromTrc: true,
    },
    reputation: {
      userId: "usr-1",
      greenAjoStars: 0,
      completedCyclesCount: 0,
      completedCommitmentsCount: 0,
      highestCompletedAmountCoins: 0,
      highestCompletedFrequency: null,
      missedContributionsCount: 0,
      defaultsCount: 0,
      resolvedDefaultsCount: 0,
      unresolvedObligationsCoins: 0,
      payoutsReceivedCount: 0,
      swapsCompletedCount: 0,
      flexAgreementsCompletedCount: 0,
      trustScore: 75,
      completedHistory: [],
    },
    activeRestrictions: [],
    ...overrides,
  };
}

function makeRoom(overrides?: Partial<AjoRoom>): AjoRoom {
  return {
    id: "room-1",
    roomCode: "TRC-AJO-1001",
    slug: "room-1",
    name: "Test Circle",
    description: "",
    category: "weekly_savers",
    visualAccent: "amber",
    createdByUserId: "usr-1",
    foundingMemberIds: [],
    contributionAmountCoins: 10000,
    frequency: ContributionFrequency.WEEKLY,
    maxParticipants: 10,
    currentCycleNumber: 1,
    recruitmentStatus: RoomRecruitmentStatus.RECRUITING,
    proposedStartDate: "2026-02-01T00:00:00.000Z",
    contributionDueDayLabel: "Weekly",
    gracePeriodHours: 48,
    reputation: {
      roomId: "room-1",
      maturityLevel: RoomMaturityLevel.NEW,
      completedCycles: 0,
      cleanCompletedCycles: 0,
      totalSettledPayoutPositions: 0,
      successfulFinancialSettlements: 0,
      defaultIncidents: 0,
      rescueSeatReplacements: 0,
      restructuringEvents: 0,
      returningMembersCount: 0,
      hasUnresolvedObligations: false,
    },
    createdAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

describe("TRC Ajo financial arithmetic & CSV safety", () => {
  it("1-2. computes exact 3% TRC service fee and net distributable pool", () => {
    const pool = calculatePoolBreakdown(10000, 10);
    expect(pool.grossPoolCoins).toBe(100000);
    expect(pool.serviceFeeRate).toBe(0.03);
    expect(pool.serviceFeeCoins).toBe(3000);
    expect(pool.netPayoutCoins).toBe(97000);
    expect(pool.serviceFeeCoins + pool.netPayoutCoins).toBe(pool.grossPoolCoins);
  });

  it("15-16. Ajo Flex reciprocal & one-sided allocations never exceed net payout", () => {
    const agreements: PayoutSharingAgreement[] = [
      {
        id: "ag-1",
        roomId: "r-1",
        cycleId: "c-1",
        cycleNumber: 1,
        agreementType: "RECIPROCAL",
        requesterUserId: "u-a",
        requesterPeriodIndex: 5,
        targetUserId: "u-b",
        targetPeriodIndex: 2,
        requestedPercentOfTarget: 40,
        reciprocalPercentOfRequester: 40,
        effectiveTargetDate: "2026-02-01T00:00:00.000Z",
        effectiveRequesterDate: "2026-03-01T00:00:00.000Z",
        status: FlexStatus.ACCEPTED,
        requesterAcceptedAt: "2026-01-02T00:00:00.000Z",
        targetAcceptedAt: "2026-01-03T00:00:00.000Z",
        expiresAt: "2026-01-10T00:00:00.000Z",
        createdAt: "2026-01-02T00:00:00.000Z",
      },
    ];

    const slot2 = calculateFlexPayoutAllocations("u-b", 2, 97000, agreements);
    expect(slot2.find((s) => s.recipientUserId === "u-b")?.amountCoins).toBe(58200);
    expect(slot2.find((s) => s.recipientUserId === "u-a")?.amountCoins).toBe(38800);
    expect(slot2.reduce((s, x) => s + x.amountCoins, 0)).toBe(97000);

    const overflow = [
      { ...agreements[0], requestedPercentOfTarget: 60 },
      { ...agreements[0], id: "ag-2", requesterUserId: "u-c", requestedPercentOfTarget: 45 },
    ];
    expect(() =>
      calculateFlexPayoutAllocations("u-b", 2, 97000, overflow)
    ).toThrow(/exceed/i);
  });

  it("18. Rescue Seat economics calculate transparent face, fee-adjusted, and discount options", () => {
    const opts = calculateRescueSeatOptions({
      paidContributionsCoins: 20000,
      remainingContributionsCoins: 30000,
      futureGrossPayoutCoins: 50000,
      futureNetPayoutCoins: 48500,
    });
    expect(opts).toHaveLength(3);
    expect(opts[0].settlementToOutgoingCoins).toBe(20000);
    expect(opts[1].settlementToOutgoingCoins).toBe(19400);
    expect(opts[2].settlementToOutgoingCoins).toBe(19000);
  });

  it("39. CSV formula-injection sanitizer neutralizes =, +, -, @ prefixes", () => {
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCsvCell("+SUM(1,2)")).toBe(`"'+SUM(1,2)"`);
    expect(escapeCsvCell("-100+A1")).toBe("'-100+A1");
    expect(escapeCsvCell("@HYPERLINK")).toBe("'@HYPERLINK");
    expect(escapeCsvCell("Safe, Value")).toBe('"Safe, Value"');
  });

  it("31-33. reconcileLedger detects imbalance cleanly", () => {
    const bal = reconcileLedger([
      {
        id: "tx-1",
        idempotencyKey: "k-1",
        roomId: "r-1",
        cycleNumber: 1,
        transactionType: "RESERVATION_HOLD",
        description: "test",
        createdAt: "2026-01-01T00:00:00Z",
        adapterSource: "ISOLATED_TEST_LEDGER",
        entries: [
          { accountId: "wallet:u1", accountType: "USER_WALLET", direction: "DEBIT", amountCoins: 5000 },
          { accountId: "escrow", accountType: "ROOM_RESERVATION_ESCROW", direction: "CREDIT", amountCoins: 5000 },
        ],
      },
    ]);
    expect(bal.isBalanced).toBe(true);
    expect(bal.discrepancyCoins).toBe(0);
  });
});

describe("TRC Ajo maturity, eligibility, restrictions, and precommitted shuffle", () => {
  it("21-22. agreed maturity thresholds map New (0), Established (1-2), Proven (3), Trusted (4-5), Longstanding (6+)", () => {
    expect(computeRoomMaturityLevel(0)).toBe(RoomMaturityLevel.NEW);
    expect(computeRoomMaturityLevel(1)).toBe(RoomMaturityLevel.ESTABLISHED);
    expect(computeRoomMaturityLevel(2)).toBe(RoomMaturityLevel.ESTABLISHED);
    expect(computeRoomMaturityLevel(3)).toBe(RoomMaturityLevel.PROVEN);
    expect(computeRoomMaturityLevel(4)).toBe(RoomMaturityLevel.TRUSTED);
    expect(computeRoomMaturityLevel(5)).toBe(RoomMaturityLevel.TRUSTED);
    expect(computeRoomMaturityLevel(6)).toBe(RoomMaturityLevel.LONGSTANDING);
  });

  it("23-26. frequency normalization + Higher-Value Exception + Yellow/Red restrictions", () => {
    expect(normalizeToMonthlyCommitmentCoins(100000, ContributionFrequency.MONTHLY)).toBe(100000);
    expect(normalizeToMonthlyCommitmentCoins(100000, ContributionFrequency.WEEKLY)).toBeGreaterThan(400000);

    // 100k Weekly (~428k/30d) unlocks 80k Monthly Longstanding room despite only 1 completed cycle
    const highRateMember = makeBaseProfile({
      reputation: {
        ...makeBaseProfile().reputation,
        completedCyclesCount: 1,
        highestCompletedAmountCoins: 100000,
        highestCompletedFrequency: ContributionFrequency.WEEKLY,
      },
    });
    const longstandingMonthlyRoom = makeRoom({
      contributionAmountCoins: 80000,
      frequency: ContributionFrequency.MONTHLY,
      reputation: {
        ...makeRoom().reputation,
        maturityLevel: RoomMaturityLevel.LONGSTANDING,
        completedCycles: 7,
      },
    });

    const evalHigh = evaluateEntryQualification({
      user: highRateMember,
      room: longstandingMonthlyRoom,
      currentOccupiedSlots: 2,
      alreadyMemberInCycle: false,
      availableWalletCoins: 200000,
    });
    expect(evalHigh.eligible).toBe(true);
    expect(evalHigh.qualifiedViaHigherValueException).toBe(true);

    // Yellow restriction ceiling check (10k -> 3k ceiling)
    const ceiling = computeYellowRestrictionCeiling(10000);
    expect(ceiling).toBe(3000);
    const yellowUser = makeBaseProfile({
      activeRestrictions: [
        {
          id: "r-y",
          userId: "usr-1",
          severity: RestrictionSeverity.YELLOW,
          reasonCode: "PRE_PAYOUT_INCOMPLETE",
          label: "Yellow",
          description: "Missed",
          previousCommitmentCoins: 10000,
          maxAllowedContributionCoins: ceiling,
          unresolvedAmountCoins: 10000,
          roomId: "r-prev",
          cycleNumber: 1,
          active: true,
          visibleOnTrcAndDatingProfile: true,
          createdAt: "2026-01-01T00:00:00Z",
          resolvedAt: null,
        },
      ],
    });
    expect(
      evaluateEntryQualification({
        user: yellowUser,
        room: makeRoom({ contributionAmountCoins: 5000 }),
        currentOccupiedSlots: 1,
        alreadyMemberInCycle: false,
        availableWalletCoins: 50000,
      }).blockingCode
    ).toBe("YELLOW_CEILING_EXCEEDED");

    expect(
      evaluateEntryQualification({
        user: yellowUser,
        room: makeRoom({ contributionAmountCoins: 2500 }),
        currentOccupiedSlots: 1,
        alreadyMemberInCycle: false,
        availableWalletCoins: 50000,
      }).eligible
    ).toBe(true);

    // Red default blocks completely
    const redUser = makeBaseProfile({
      activeRestrictions: [
        {
          ...yellowUser.activeRestrictions[0],
          severity: RestrictionSeverity.RED,
          reasonCode: "POST_PAYOUT_UNRESOLVED_DEFAULT",
        },
      ],
    });
    expect(
      evaluateEntryQualification({
        user: redUser,
        room: makeRoom({ contributionAmountCoins: 1000 }),
        currentOccupiedSlots: 1,
        alreadyMemberInCycle: false,
        availableWalletCoins: 50000,
      }).blockingCode
    ).toBe("RED_RESTRICTION");
  });

  it("8. two-phase precommitment & unbiased rejection-sampling shuffle verifies deterministically and detects tampering", () => {
    const pre = createCyclePrecommitment("cycle-uuid-1", "2026-02-01T12:00:00.000Z");
    const users = ["u-1", "u-2", "u-3", "u-4", "u-5"];
    const audit = generateVerifiablePayoutRotation({
      cycleId: "cycle-uuid-1",
      roomId: "room-uuid-1",
      cycleNumber: 1,
      memberUserIds: users,
      precommitment: pre,
      clientEntropy: "final-seat-abc",
    });

    expect(audit.algorithm).toBe(AJO_ROTATION_ALGORITHM);
    expect(audit.precommitmentHash).toBe(pre.precommitmentHash);
    expect(audit.resultingOrderUserIds).toHaveLength(5);
    expect(new Set(audit.resultingOrderUserIds).size).toBe(5);
    expect(verifyCycleRotationProof(audit)).toBe(true);

    // Reordering post-hoc MUST fail cryptographic verification
    const tampered = {
      ...audit,
      resultingOrderUserIds: [...audit.resultingOrderUserIds].reverse(),
    };
    expect(verifyCycleRotationProof(tampered)).toBe(false);

    // Permutation invariance across input array order
    const a = unbiasedShuffleWithSeed(["u-b", "u-a", "u-c"], "seed-x");
    const b = unbiasedShuffleWithSeed(["u-c", "u-a", "u-b"], "seed-x");
    expect(a).toEqual(b);
  });

  it("13-14. swap conflict detection rejects overlapping active swap proposals", () => {
    const conflict = detectSwapConflict({
      requesterUserId: "u-3",
      targetUserId: "u-2",
      requesterOriginalPeriod: 3,
      targetOriginalPeriod: 2,
      existingSwaps: [
        {
          id: "sw-1",
          roomId: "r-1",
          cycleId: "c-1",
          requesterUserId: "u-1",
          requesterOriginalPeriod: 1,
          targetUserId: "u-2",
          targetOriginalPeriod: 2,
          proposedRequesterNewPeriod: 2,
          proposedTargetNewPeriod: 1,
          agreedByUserIds: ["u-1"],
          status: SwapStatus.PENDING,
          expiresAt: "2026-02-05T00:00:00Z",
          createdAt: "2026-02-01T00:00:00Z",
          resolvedAt: null,
        },
      ],
    });
    expect(conflict).toContain("sw-1");
  });
});


describe("slot-based Ajo rotation", () => {
  it("allocates multiple independently identified slots owned by one member", () => {
    const cycleId = "cycle-multi-slot";
    const precommitment = createCyclePrecommitment(cycleId, "2027-01-02T00:00:00.000Z");
    const proof = generateVerifiableSlotRotation({
      cycleId,
      roomId: "room-1",
      cycleNumber: 1,
      precommitment,
      clientEntropy: "test-entropy",
      slots: [
        { slotId: "slot-a", ownerUserId: "same-member" },
        { slotId: "slot-b", ownerUserId: "same-member" },
        { slotId: "slot-c", ownerUserId: "other-member" },
      ],
    });

    expect(proof.resultingOrderSlotIds).toHaveLength(3);
    expect(new Set(proof.resultingOrderSlotIds).size).toBe(3);
    expect(proof.slotOwners.filter(s => s.ownerUserId === "same-member")).toHaveLength(2);
    expect(verifySlotRotationProof(proof)).toBe(true);
  });

  it("rejects duplicate slot IDs and tampered ownership", () => {
    const cycleId = "cycle-multi-slot-tamper";
    const precommitment = createCyclePrecommitment(cycleId, "2027-01-02T00:00:00.000Z");
    expect(() => generateVerifiableSlotRotation({
      cycleId,
      roomId: "room-1",
      cycleNumber: 1,
      precommitment,
      clientEntropy: "test-entropy",
      slots: [
        { slotId: "duplicate", ownerUserId: "member-a" },
        { slotId: "duplicate", ownerUserId: "member-b" },
      ],
    })).toThrow("Slot IDs must be unique");

    const proof = generateVerifiableSlotRotation({
      cycleId,
      roomId: "room-1",
      cycleNumber: 1,
      precommitment,
      clientEntropy: "test-entropy",
      slots: [
        { slotId: "slot-a", ownerUserId: "member-a" },
        { slotId: "slot-b", ownerUserId: "member-b" },
      ],
    });
    proof.slotOwners[0].ownerUserId = "attacker";
    expect(verifySlotRotationProof(proof)).toBe(false);
  });
});


describe("slot rotation proof boundary validation", () => {
  const makeProof = () => {
    const cycleId = "cycle-proof-boundary";
    return generateVerifiableSlotRotation({
      cycleId,
      roomId: "room-proof-boundary",
      cycleNumber: 1,
      precommitment: createCyclePrecommitment(cycleId, "2027-01-02T00:00:00.000Z"),
      clientEntropy: "boundary-test-entropy",
      slots: [
        { slotId: "slot-1", ownerUserId: "member-a" },
        { slotId: "slot-2", ownerUserId: "member-a" },
        { slotId: "slot-3", ownerUserId: "member-b" },
      ],
    });
  };

  it("rejects missing, extra, duplicated, or whitespace-only order entries", () => {
    const missing = makeProof();
    missing.resultingOrderSlotIds.pop();
    expect(verifySlotRotationProof(missing)).toBe(false);

    const extra = makeProof();
    extra.resultingOrderSlotIds[0] = "not-a-slot";
    expect(verifySlotRotationProof(extra)).toBe(false);

    const duplicate = makeProof();
    duplicate.resultingOrderSlotIds[1] = duplicate.resultingOrderSlotIds[0];
    expect(verifySlotRotationProof(duplicate)).toBe(false);

    const blank = makeProof();
    blank.resultingOrderSlotIds[0] = " ";
    expect(verifySlotRotationProof(blank)).toBe(false);
  });

  it("rejects empty or untrimmed owner and slot identities", () => {
    const emptyOwner = makeProof();
    emptyOwner.slotOwners[0].ownerUserId = "";
    expect(verifySlotRotationProof(emptyOwner)).toBe(false);

    const whitespaceOwner = makeProof();
    whitespaceOwner.slotOwners[0].ownerUserId = " member-a";
    expect(verifySlotRotationProof(whitespaceOwner)).toBe(false);

    const whitespaceSlot = makeProof();
    whitespaceSlot.slotOwners[0].slotId = " slot-1";
    expect(verifySlotRotationProof(whitespaceSlot)).toBe(false);

    expect(() => generateVerifiableSlotRotation({
      cycleId: "bad-slot-input",
      roomId: "room",
      cycleNumber: 1,
      slots: [
        { slotId: "slot-a", ownerUserId: "member-a" },
        { slotId: "slot-b", ownerUserId: " " },
      ],
    })).toThrow(/trimmed, non-empty/i);
  });

  it("rejects unsupported algorithm identifiers and malformed timestamps without throwing", () => {
    const wrongAlgorithm = makeProof();
    wrongAlgorithm.algorithm = "legacy-user-rotation";
    expect(verifySlotRotationProof(wrongAlgorithm)).toBe(false);

    const badTimestamp = makeProof();
    badTimestamp.precommitmentCreatedAt = "not-a-date";
    expect(verifySlotRotationProof(badTimestamp)).toBe(false);
  });
});
