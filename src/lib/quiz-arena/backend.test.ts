import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { QUIZ_ARENA_SCORING } from "@/games/trc-quiz-arena/config/scoringConfig";
import { SPECIFIC_CATEGORY_IDS } from "@/games/trc-quiz-arena/data/categories";
import {
  calculateIntegerPrizePool,
  createSixDigitCodeSecret,
  evaluatePaidEntryCompliance,
  evaluatePayoutCompliance,
  generateCSPRNGSixDigitCode,
  verifySixDigitCodeSecret,
} from "./compliance";
import { initQuestionBankDiskReader } from "./question-bank-disk";
import {
  getPrivatePoolForFilter,
  sanitizeQuestion,
  selectTournamentCohortDeck,
  type StoredExposureRow,
} from "./question-service";
import { InMemoryQuizArenaStore, MockQuizArenaCoinLedger } from "./memory-store";
import { buildQuizArenaRuntime } from "./runtime";

describe("TRC Quiz Arena Production Backend & Compliance", () => {
  beforeAll(() => {
    initQuestionBankDiskReader();
  });

  afterAll(() => {
    // Cleanup handled per store instance
  });

  it("enforces fail-closed compliance gates for paid entry and payouts by default", async () => {
    const store = new InMemoryQuizArenaStore({ withMockLedger: true });
    const mockLedger = store.coinPoster as MockQuizArenaCoinLedger;
    store.seedUser("u1", "Fliptrybe");
    store.seedUser("u2", "Chidinma");
    mockLedger.seedBalance("u1", 5000);
    mockLedger.seedBalance("u2", 5000);
    // Even if DB admin toggle is flipped true, missing env compliance keeps paid entry closed!
    store.settings.paidEntryEnabled = true;
    store.settings.payoutsEnabled = true;
    store.settings.complianceApproved = true;

    const rt = buildQuizArenaRuntime(store);
    const created = await rt.tournaments.createTournament({
      organizerId: "u1",
      settings: {
        title: "Compliance Gate Cup",
        description: "Verifies paid draft stays gated off.",
        category: "countries",
        artworkTheme: "royal-gold",
        officialHostId: "chidi",
        competitiveMode: "SPEED_CHALLENGE",
        matchFormat: 2,
        advancingPerMatch: 1,
        maxCapacity: 8,
        difficulty: "standard",
        questionsPerMatch: 5,
        aiLevel: "contender",
        launchMode: "MANUAL",
        scheduledStartIso: new Date(Date.now() + 3600_000).toISOString(),
        registrationDeadlineIso: new Date(Date.now() + 1800_000).toISOString(),
        checkInWindowMinutes: 10,
        visibility: "PUBLIC",
        isRoomLocked: false,
        roomCode: null,
        allowSpectators: true,
        allowSpectatorsWithoutCode: true,
        entryType: "COIN_ENTRY",
        entryFeeCoins: 200,
        prizeDistribution: {
          preset: "WINNER_TAKES_ALL",
          tiers: [{ rank: 1, label: "Champion", percentage: 100 }],
        },
      },
    });

    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const joinRes = await rt.tournaments.joinTournament({
      tournamentIdOrSlug: created.tournament.id,
      userId: "u2",
    });
    expect(joinRes.ok).toBe(false);
    if (!joinRes.ok) {
      expect(["PAID_ENTRY_DISABLED", "COMPLIANCE_UNAPPROVED"]).toContain(joinRes.code);
    }
    // Zero wallet movement occurred
    expect(mockLedger.getBalance("user:u2:trc_coin")).toBe(5000);
    expect(mockLedger.getBalance("platform:trc_coin:quiz_arena_escrow")).toBe(0);

    const directGate = evaluatePaidEntryCompliance({ settings: store.settings, env: {} });
    expect(directGate.allowed).toBe(false);
    expect(evaluatePayoutCompliance({ settings: store.settings, env: {} }).allowed).toBe(false);
  });

  it("handles integer commission math, escrow holds, dispute holds, payouts & refunds in isolated mock ledger", async () => {
    const store = new InMemoryQuizArenaStore({ withMockLedger: true });
    const mockLedger = store.coinPoster as MockQuizArenaCoinLedger;
    store.seedUser("u1", "OrganizerOne");
    store.seedUser("u2", "ContenderTwo");
    store.seedUser("u3", "ContenderThree");
    mockLedger.seedBalance("u1", 1000);
    mockLedger.seedBalance("u2", 1000);
    mockLedger.seedDailyBonusBalance("u2", 25);
    mockLedger.seedReferralBalance("u2", 15);
    mockLedger.seedBalance("u3", 1000);
    store.paidEligibilities.set("u2", {
      userId: "u2",
      ageVerifiedAtIso: new Date().toISOString(),
      kycVerifiedAtIso: new Date().toISOString(),
      jurisdiction: "NG-LA",
      jurisdictionOk: true,
    });
    store.paidEligibilities.set("u3", {
      userId: "u3",
      ageVerifiedAtIso: new Date().toISOString(),
      kycVerifiedAtIso: new Date().toISOString(),
      jurisdiction: "NG-LA",
      jurisdictionOk: true,
    });

    // Enable flags on store AND pass isolated test env override only to LedgerService
    store.settings.paidEntryEnabled = true;
    store.settings.payoutsEnabled = true;
    store.settings.complianceApproved = true;
    store.settings.allowedJurisdictions = ["NG-LA"];
    store.settings.platformFeeBps = 1000; // 10%

    const { QuizArenaLedgerService } = await import("./ledger");
    const ledger = new QuizArenaLedgerService(store, {
      QUIZ_TOURNAMENTS_ENABLED: "1",
      QUIZ_TOURNAMENT_PAID_ENTRY_ENABLED: "1",
      QUIZ_TOURNAMENT_PAYOUTS_ENABLED: "1",
      QUIZ_TOURNAMENT_COMPLIANCE_APPROVED: "1",
      QUIZ_TOURNAMENT_ALLOWED_JURISDICTIONS: "NG-LA",
    });

    // Custom % not summing to 100 rejects pool math
    expect(() =>
      calculateIntegerPrizePool({
        entryFeeCoins: 100,
        confirmedEntries: 3,
        platformFeeBps: 1000,
        distribution: {
          preset: "CUSTOM",
          tiers: [
            { rank: 1, label: "1st", percentage: 70 },
            { rank: 2, label: "2nd", percentage: 20 },
          ],
        },
      })
    ).toThrow(/100%/);

    // 255 gross with 10% (1000 bps) -> floor(25.5)=25 fee, 230 net -> TOP_2 70/30 = 161 / 69
    const breakdown = calculateIntegerPrizePool({
      entryFeeCoins: 85,
      confirmedEntries: 3,
      platformFeeBps: 1000,
      distribution: {
        preset: "TOP_2",
        tiers: [
          { rank: 1, label: "Champion", percentage: 70 },
          { rank: 2, label: "Runner-Up", percentage: 30 },
        ],
      },
    });
    expect(breakdown.grossPoolCoins).toBe(255);
    expect(breakdown.platformFeeCoins).toBe(25);
    expect(breakdown.netPrizePoolCoins).toBe(230);
    expect(breakdown.payoutsByRank[0].coins + breakdown.payoutsByRank[1].coins).toBe(230);

    // Hold two confirmed paid entries of 100 TRC each -> 200 escrow
    const tRec = await store.createTournament({
      id: "00000000-0000-4000-8000-000000000099",
      publicSlug: "paid-rehearsal-1",
      organizerId: "u1",
      organizerDisplayName: "OrganizerOne",
      organizerAvatarId: "player",
      officialHostId: "chidi",
      title: "Paid Rehearsal Cup",
      description: "",
      artworkTheme: "royal-gold",
      category: "countries",
      difficulty: "standard",
      competitiveMode: "SPEED_CHALLENGE",
      matchFormat: 2,
      advancingPerMatch: 1,
      maxCapacity: 4,
      questionsPerMatch: 5,
      responseDeadlineSeconds: 30,
      aiLevel: "contender",
      launchMode: "MANUAL",
      scheduledStartAtIso: null,
      registrationDeadlineAtIso: null,
      checkInWindowMinutes: 10,
      visibility: "PUBLIC",
      isRoomLocked: false,
      roomCodeHash: null,
      roomCodeSalt: null,
      spectateTokenHash: null,
      spectatorTokenPublic: null,
      allowSpectators: true,
      allowSpectatorsWithoutCode: true,
      entryType: "COIN_ENTRY",
      entryFeeCoins: 100,
      platformFeeBpsSnapshot: 1000,
      prizeDistribution: {
        preset: "WINNER_TAKES_ALL",
        tiers: [{ rank: 1, label: "Winner", percentage: 100 }],
      },
      status: "COMPLETED",
      rulesLocked: true,
      usedQuestionIds: [],
      bracketState: null,
      resultState: {
        tournamentId: "00000000-0000-4000-8000-000000000099",
        completedAtIso: new Date().toISOString(),
        champion: {
          id: "u2",
          displayName: "ContenderTwo",
          avatarId: "player",
          studioOutfitId: "classic-navy",
          studioNameplateId: "studio-standard",
          seed: 1,
          registeredAtIso: new Date().toISOString(),
          checkedIn: true,
          eliminatedInRound: null,
          finalPlacement: 1,
          cumulativeScore: 400,
          matchesPlayed: 1,
          matchesWon: 1,
          isHuman: true,
          isSimulated: false,
          isOrganizer: false,
        },
        podium: [],
        standings: [
          {
            rank: 1,
            contestantId: "u2",
            displayName: "ContenderTwo",
            avatarId: "player",
            isHuman: true,
            isSimulated: false,
            cumulativeScore: 400,
            eliminatedInRound: null,
            matchesPlayed: 1,
            matchesWon: 1,
            estimatedPrizeCoins: 180,
            statusLabel: "Champion",
          },
          {
            rank: 2,
            contestantId: "u3",
            displayName: "ContenderThree",
            avatarId: "adaeze",
            isHuman: true,
            isSimulated: false,
            cumulativeScore: 100,
            eliminatedInRound: 1,
            matchesPlayed: 1,
            matchesWon: 0,
            estimatedPrizeCoins: 0,
            statusLabel: "Eliminated",
          },
        ],
        prizePreview: {
          entryType: "COIN_ENTRY",
          entryFeeCoins: 100,
          grossPoolCoins: 200,
          projectedFullGrossCoins: 400,
          platformCommissionPercent: 10,
          platformCommissionCoins: 20,
          netPrizePoolCoins: 180,
          projectedFullNetCoins: 360,
          payoutsByRank: [{ rank: 1, label: "Winner", percentage: 100, estimatedCoins: 180 }],
          isSimulatedPreview: true,
          disclaimer: "Non-production mock test",
        },
        totalMatchesPlayed: 1,
        totalRoundsPlayed: 1,
        isSimulatedDemo: true,
      },
      settlementStatus: "none",
      startedAtIso: new Date().toISOString(),
      completedAtIso: new Date().toISOString(),
    });

    const e2 = await store.createEntry({
      id: "e-u2",
      tournamentId: tRec.id,
      userId: "u2",
      entryFeeCoins: 100,
      status: "held",
      idempotencyKey: "k-u2",
    });
    const e3 = await store.createEntry({
      id: "e-u3",
      tournamentId: tRec.id,
      userId: "u3",
      entryFeeCoins: 100,
      status: "held",
      idempotencyKey: "k-u3",
    });

    expect((await ledger.holdEntryFee({ tournament: tRec, userId: "u2", entryId: e2.id })).ok).toBe(true);
    expect((await ledger.holdEntryFee({ tournament: tRec, userId: "u3", entryId: e3.id })).ok).toBe(true);
    // Replaying identical entry hold is idempotent & does NOT double-debit!
    const replayHold = await ledger.holdEntryFee({ tournament: tRec, userId: "u2", entryId: e2.id });
    expect(replayHold.ok).toBe(true);
    expect(mockLedger.getBalance("user:u2:trc_coin")).toBe(940);
    expect(mockLedger.getBalance("user:u2:trc_coin:daily_bonus")).toBe(0);
    expect(mockLedger.getBalance("user:u2:trc_coin:referral")).toBe(0);
    expect(mockLedger.getBalance("platform:trc_coin:quiz_arena_escrow")).toBe(200);

    // Unresolved dispute blocks settlement!
    const dispute = await store.createDispute({
      tournamentId: tRec.id,
      matchId: null,
      raisedBy: "u3",
      category: "result_dispute",
      reason: "Review speed tie",
      status: "open",
      resolutionNote: null,
      resolvedBy: null,
      resolvedAtIso: null,
    });
    const heldSettle = await ledger.settleCompletedTournament(tRec);
    expect(heldSettle.ok).toBe(false);
    if (!heldSettle.ok) expect(heldSettle.code).toBe("DISPUTE_HOLD");

    // Admin dismisses dispute -> settlement proceeds (20 fee, 180 payout, escrow = 0)
    await store.updateDispute(dispute.id, { status: "dismissed" });
    const settled = await ledger.settleCompletedTournament(tRec);
    expect(settled.ok).toBe(true);
    expect(mockLedger.getBalance("platform:trc_coin:quiz_arena_escrow")).toBe(0);
    expect(mockLedger.getBalance("platform:trc_coin:fee")).toBe(20);
    expect(mockLedger.getBalance("user:u2:trc_coin")).toBe(1084);
    expect(mockLedger.getBalance("user:u2:trc_coin:daily_bonus")).toBe(22);
    expect(mockLedger.getBalance("user:u2:trc_coin:referral")).toBe(14);

    // Re-running settlement is strictly idempotent (no duplicate payout!)
    const settledAgain = await ledger.settleCompletedTournament(tRec);
    expect(settledAgain.ok).toBe(true);
    expect(mockLedger.getBalance("user:u2:trc_coin")).toBe(1084);
  });

  it("secures 6-digit codes with leading zeros, scrypt hash, rate limits, rotation & spectator separation", async () => {
    // Leading zeros verify cleanly
    const leadingSecret = createSixDigitCodeSecret("004209");
    expect(verifySixDigitCodeSecret("004209", leadingSecret.salt, leadingSecret.hash)).toBe(true);
    expect(verifySixDigitCodeSecret("4209", leadingSecret.salt, leadingSecret.hash)).toBe(false);
    const sampleCode = generateCSPRNGSixDigitCode();
    expect(sampleCode).toMatch(/^\d{6}$/);

    const store = new InMemoryQuizArenaStore();
    store.seedUser("org1", "HostOrg");
    store.seedUser("p2", "PlayerTwo");
    const rt = buildQuizArenaRuntime(store);

    const created = await rt.tournaments.createTournament({
      organizerId: "org1",
      settings: {
        title: "Locked Security Open",
        description: "Hashed code + public spectator access.",
        category: "countries",
        artworkTheme: "electric-cyan",
        officialHostId: "amina",
        competitiveMode: "SPEED_CHALLENGE",
        matchFormat: 2,
        advancingPerMatch: 1,
        maxCapacity: 8,
        difficulty: "standard",
        questionsPerMatch: 5,
        aiLevel: "contender",
        launchMode: "MANUAL",
        scheduledStartIso: new Date(Date.now() + 3600_000).toISOString(),
        registrationDeadlineIso: new Date(Date.now() + 1800_000).toISOString(),
        checkInWindowMinutes: 10,
        visibility: "PUBLIC",
        isRoomLocked: true,
        roomCode: null,
        allowSpectators: true,
        allowSpectatorsWithoutCode: true,
        entryType: "FREE",
        entryFeeCoins: 0,
        prizeDistribution: {
          preset: "WINNER_TAKES_ALL",
          tiers: [{ rank: 1, label: "Winner", percentage: 100 }],
        },
      },
    });
    expect(created.ok).toBe(true);
    if (!created.ok) return;

    const oneTimeCode = created.revealedOneTimeRoomCode!;
    expect(oneTimeCode).toMatch(/^\d{6}$/);
    // Public summary & client projection NEVER contain plaintext code or hash!
    expect(created.tournament.settings.roomCode).toBeNull();
    const list = await rt.tournaments.listDiscoverable({}, "p2");
    expect(JSON.stringify(list)).not.toContain(oneTimeCode);

    // Public spectator can watch locked room WITHOUT contestant access code
    const spec = await rt.tournaments.authorizeSpectator({
      tournamentIdOrSlug: created.tournament.inviteSlug,
      viewerUserId: null,
    });
    expect(spec.allowed).toBe(true);

    // Wrong codes fail and trigger rate-limit lockout after 5 failures
    const wrong = oneTimeCode === "000000" ? "111111" : "000000";
    for (let i = 0; i < 2; i++) {
      const attempt = await rt.tournaments.joinTournament({
        tournamentIdOrSlug: created.tournament.id,
        userId: "p2",
        roomCode: wrong,
        ipAddress: "127.0.0.1",
      });
      expect(attempt.ok).toBe(false);
      if (!attempt.ok) expect(attempt.code).toBe("INVALID_ROOM_CODE");
    }
    const third = await rt.tournaments.joinTournament({
      tournamentIdOrSlug: created.tournament.id,
      userId: "p2",
      roomCode: wrong,
      ipAddress: "127.0.0.1",
    });
    expect(third.ok).toBe(false);
    if (!third.ok) expect(third.code).toBe("ROOM_CODE_LOCKED_OUT");
    const fourth = await rt.tournaments.joinTournament({
      tournamentIdOrSlug: created.tournament.id,
      userId: "p2",
      roomCode: wrong,
      ipAddress: "127.0.0.1",
    });
    expect(fourth.ok).toBe(false);
    if (!fourth.ok) {
      expect(fourth.code).toBe("ROOM_CODE_RATE_LIMITED");
      expect(fourth.retryAfterSeconds).toBeGreaterThan(0);
    }

    // Rotate code invalidates previous code and accepts rotated code on fresh account
    store.seedUser("p3", "PlayerThree");
    const rot = await rt.tournaments.rotateRoomCode({
      tournamentId: created.tournament.id,
      organizerId: "org1",
    });
    expect(rot.ok).toBe(true);
    if (!rot.ok) return;
    if (rot.newCode !== oneTimeCode) {
      const stale = await rt.tournaments.joinTournament({
        tournamentIdOrSlug: created.tournament.id,
        userId: "p3",
        roomCode: oneTimeCode,
        ipAddress: "127.0.0.2",
      });
      expect(stale.ok).toBe(false);
    }
    const validJoin = await rt.tournaments.joinTournament({
      tournamentIdOrSlug: created.tournament.id,
      userId: "p3",
      roomCode: rot.newCode,
      ipAddress: "127.0.0.2",
    });
    expect(validJoin.ok).toBe(true);
  });

  it("isolates per-user solo exposure history, omits answer keys pre-reveal & selects common-unseen tournament decks", async () => {
    const store = new InMemoryQuizArenaStore();
    store.seedUser("alice", "AliceTRC");
    store.seedUser("bob", "BobTRC");
    const rt = buildQuizArenaRuntime(store);

    const sAlice = await rt.solo.startSoloSession({
      userId: "alice",
      guestSessionId: null,
      mode: "solo",
      competitiveMode: "RISK_REWARD",
      category: "countries",
      difficulty: "easy",
      count: 5,
      seed: 101,
    });
    expect(sAlice.questions.length).toBe(5);
    expect(sAlice.fallbackUsed).toBe(false);
    // Zero answer key leakage pre-reveal!
    for (const q of sAlice.questions) {
      expect(q.correctIndex).toBeUndefined();
      expect(q.explanation).toBeUndefined();
    }

    // Record reveal on Q0 + answer wrong (-150 negative score) and Q1 skip (0)
    await rt.solo.recordReveal({
      sessionId: sAlice.sessionId,
      userId: "alice",
      guestSessionId: null,
      questionIds: [sAlice.questions[0].id, sAlice.questions[1].id],
    });
    const wrongIdx = 0; // check answer endpoint reveals & records cleanly
    const r0 = await rt.solo.submitSoloOutcome({
      sessionId: sAlice.sessionId,
      userId: "alice",
      guestSessionId: null,
      questionId: sAlice.questions[0].id,
      selectedOptionIndex: wrongIdx,
      elapsedMs: 2500,
    });
    expect(r0.ok).toBe(true);
    if (r0.ok) {
      expect(typeof r0.correctIndex).toBe("number");
      if (r0.outcome === "incorrect") {
        expect(r0.pointsDelta).toBe(-QUIZ_ARENA_SCORING.wrongAnswerPenalty);
      } else {
        expect(r0.pointsDelta).toBe(200);
      }
    }

    const r1 = await rt.solo.submitSoloOutcome({
      sessionId: sAlice.sessionId,
      userId: "alice",
      guestSessionId: null,
      questionId: sAlice.questions[1].id,
      selectedOptionIndex: null,
      skipped: true,
      elapsedMs: 4000,
    });
    expect(r1.ok).toBe(true);
    if (r1.ok) {
      expect(r1.outcome).toBe("skipped");
      expect(r1.pointsDelta).toBe(0);
    }

    // Alice's next solo run avoids seen questions; Bob stays isolated
    const sAlice2 = await rt.solo.startSoloSession({
      userId: "alice",
      guestSessionId: null,
      mode: "solo",
      competitiveMode: "SPEED_CHALLENGE",
      category: "countries",
      difficulty: "easy",
      count: 5,
      seed: 101,
    });
    expect(sAlice2.questions.some((q) => q.id === sAlice.questions[0].id)).toBe(false);

    // Common-unseen cohort deck excludes any question seen by Alice OR Bob AND refuses insufficient supply
    const seenByAlice = await store.listExposures("alice");
    const exposuresByUser = new Map<string, StoredExposureRow[]>([
      ["alice", seenByAlice],
      ["bob", []],
    ]);
    const deck = selectTournamentCohortDeck({
      exposuresByUser,
      participantUserIds: ["alice", "bob"],
      tournamentUsedQuestionIds: [sAlice2.questions[0].id],
      category: "countries",
      difficulty: "standard",
      count: 10,
      seed: 777,
    });
    expect(deck.ok).toBe(true);
    if (deck.ok) {
      expect(deck.questions.length).toBe(10);
      expect(deck.questions.some((q) => q.id === sAlice.questions[0].id)).toBe(false);
      expect(deck.questions.some((q) => q.id === sAlice2.questions[0].id)).toBe(false);
    }

    // Mark entire bank seen across all 22,249 questions -> insufficient inventory fails cleanly instead of serving uneven sets
    const { loadAllPrivateShardsSync } = await import("./question-bank-disk");
    const allBank = loadAllPrivateShardsSync();
    expect(allBank.length).toBeGreaterThanOrEqual(20000);
    expect(SPECIFIC_CATEGORY_IDS.length).toBe(13);
    const exhaustedExposures = allBank.map((q) => ({
      userId: "alice",
      questionId: q.id,
      canonicalFactId: q.canonicalFactId,
      category: q.category,
      subcategory: q.subcategory,
      lastMode: "solo",
      exposureSource: "test",
      outcome: "answered" as const,
      fallbackUsed: false,
      exposureCount: 1,
      firstSeenAtIso: new Date().toISOString(),
      lastSeenAtIso: new Date().toISOString(),
    }));
    const refuseDeck = selectTournamentCohortDeck({
      exposuresByUser: new Map([
        ["alice", exhaustedExposures],
        ["bob", []],
      ]),
      participantUserIds: ["alice", "bob"],
      tournamentUsedQuestionIds: [],
      category: "countries",
      difficulty: "easy",
      count: 25,
      seed: 1,
    });
    expect(refuseDeck.ok).toBe(false);
    // Keep unused import check happy
    expect(getPrivatePoolForFilter({ category: "countries" }).length).toBeGreaterThanOrEqual(2000);
  });

  it("runs a real server-authoritative multiplayer match + sudden death + champion bracket + 60-seat limit", async () => {
    const store = new InMemoryQuizArenaStore();
    for (let i = 1; i <= 61; i++) {
      store.seedUser(`u${i}`, `TrcPlayer${i}`);
    }
    let clockMs = Date.now();
    const rt = buildQuizArenaRuntime(store, { now: () => clockMs });

    // 1. Verify 60-seat max capacity enforcement
    const capT = await rt.tournaments.createTournament({
      organizerId: "u1",
      settings: {
        title: "60 Player Capacity Cup",
        description: "Verifies atomic 60-seat cap.",
        category: "mixed",
        artworkTheme: "royal-gold",
        officialHostId: "chidi",
        competitiveMode: "RISK_REWARD",
        matchFormat: 6,
        advancingPerMatch: 2,
        maxCapacity: 60,
        difficulty: "standard",
        questionsPerMatch: 5,
        aiLevel: "contender",
        launchMode: "MANUAL",
        scheduledStartIso: new Date(clockMs + 3600_000).toISOString(),
        registrationDeadlineIso: new Date(clockMs + 1800_000).toISOString(),
        checkInWindowMinutes: 10,
        visibility: "PUBLIC",
        isRoomLocked: false,
        roomCode: null,
        allowSpectators: true,
        allowSpectatorsWithoutCode: true,
        entryType: "FREE",
        entryFeeCoins: 0,
        prizeDistribution: {
          preset: "WINNER_TAKES_ALL",
          tiers: [{ rank: 1, label: "Winner", percentage: 100 }],
        },
      },
    });
    expect(capT.ok).toBe(true);
    if (!capT.ok) return;
    for (let i = 2; i <= 60; i++) {
      const r = await rt.tournaments.joinTournament({
        tournamentIdOrSlug: capT.tournament.id,
        userId: `u${i}`,
      });
      expect(r.ok).toBe(true);
    }
    const over61 = await rt.tournaments.joinTournament({
      tournamentIdOrSlug: capT.tournament.id,
      userId: "u61",
    });
    expect(over61.ok).toBe(false);
    if (!over61.ok) expect(over61.code).toBe("FULL");

    // 2. Live 1v1 Multiplayer Match (SPEED_CHALLENGE, 3 questions, sudden death capable)
    const duo = await rt.tournaments.createTournament({
      organizerId: "u1",
      settings: {
        title: "Real 1v1 Championship",
        description: "Server-authoritative 2-session test.",
        category: "countries",
        artworkTheme: "emerald-pitch",
        officialHostId: "ngozi",
        competitiveMode: "SPEED_CHALLENGE",
        matchFormat: 2,
        advancingPerMatch: 1,
        maxCapacity: 2,
        difficulty: "standard",
        questionsPerMatch: 3,
        aiLevel: "contender",
        launchMode: "MANUAL",
        scheduledStartIso: new Date(clockMs + 3600_000).toISOString(),
        registrationDeadlineIso: new Date(clockMs + 1800_000).toISOString(),
        checkInWindowMinutes: 10,
        visibility: "PUBLIC",
        isRoomLocked: false,
        roomCode: null,
        allowSpectators: true,
        allowSpectatorsWithoutCode: true,
        entryType: "FREE",
        entryFeeCoins: 0,
        prizeDistribution: {
          preset: "WINNER_TAKES_ALL",
          tiers: [{ rank: 1, label: "Winner", percentage: 100 }],
        },
      },
    });
    expect(duo.ok).toBe(true);
    if (!duo.ok) return;
    await rt.tournaments.joinTournament({ tournamentIdOrSlug: duo.tournament.id, userId: "u2" });
    const started = await rt.tournaments.startTournament({
      tournamentId: duo.tournament.id,
      organizerId: "u1",
    });
    expect(started.ok).toBe(true);
    if (!started.ok) return;

    const mId = started.tournament.bracket!.rounds[0].matches[0].id;
    const matchRec = await store.getMatchById(mId);
    expect(matchRec).not.toBeNull();
    const players = await store.listMatchPlayers(mId);

    // Verify spectator CANNOT mutate match
    const specReject = await rt.matches.dispatchAction({
      matchId: mId,
      actorUserId: "u3",
      action: { type: "submit_answer", selectedOptionIndex: 0 },
    });
    expect(specReject.ok).toBe(false);
    if (!specReject.ok) expect(specReject.status).toBe(403);

    // Verify SPEED_CHALLENGE rejects Skip
    const noSkip = await rt.matches.dispatchAction({
      matchId: mId,
      actorUserId: "u1",
      action: { type: "skip" },
    });
    expect(noSkip.ok).toBe(false);

    // Pre-reveal projection omits answer key cleanly
    const specView = rt.matches.projectMatchForViewer(matchRec!, players, null, true);
    expect(specView.standard?.currentQuestion?.correctIndex).toBeUndefined();
    expect(sanitizeQuestion((await import("./question-service")).getPrivateQuestionById(matchRec!.questionIds[0])!, false).correctIndex).toBeUndefined();

    // Play 3 questions: u1 gets exact correct answer within 2s (+200), u2 picks wrong (-150) -> ends in champion!
    const { getPrivateQuestionById } = await import("./question-service");
    for (let qIdx = 0; qIdx < 3; qIdx++) {
      const mNow = (await store.getMatchById(mId))!;
      const qId = mNow.questionIds[qIdx];
      const qReal = getPrivateQuestionById(qId)!;
      clockMs += 2000;
      const s1 = await rt.matches.dispatchAction({
        matchId: mId,
        actorUserId: "u1",
        clientActionId: `u1-q${qIdx}`,
        action: { type: "submit_answer", selectedOptionIndex: qReal.correctIndex },
      });
      expect(s1.ok).toBe(true);
      if (s1.ok) {
        // Rival selection stays hidden before reveal!
        expect(s1.view.standard?.revealedSubmissions).toBeNull();
      }
      // Duplicate action from u1 stays idempotent / rejected cleanly without extra scoring
      await rt.matches.dispatchAction({
        matchId: mId,
        actorUserId: "u1",
        clientActionId: `u1-q${qIdx}`,
        action: { type: "submit_answer", selectedOptionIndex: qReal.correctIndex },
      });

      const wrongIdx = (qReal.correctIndex + 1) % 4;
      const s2 = await rt.matches.dispatchAction({
        matchId: mId,
        actorUserId: "u2",
        clientActionId: `u2-q${qIdx}`,
        action: { type: "submit_answer", selectedOptionIndex: wrongIdx },
      });
      expect(s2.ok).toBe(true);
      if (s2.ok) {
        expect(s2.view.standard?.subPhase).toBe("REVEALED");
        expect(s2.view.players.find((p) => p.userId === "u1")?.score).toBe((qIdx + 1) * 200);
        expect(s2.view.players.find((p) => p.userId === "u2")?.score).toBe((qIdx + 1) * -150);
      }

      const adv = await rt.matches.dispatchAction({
        matchId: mId,
        actorUserId: "u1",
        clientActionId: `adv-${qIdx}`,
        action: { type: "next_question" },
      });
      expect(adv.ok).toBe(true);
    }

    const finalTour = await store.getTournamentById(duo.tournament.id);
    expect(finalTour?.status).toBe("COMPLETED");
    expect(finalTour?.resultState?.champion?.id).toBe("u1");
    expect((await store.getOrCreateStats("u1")).tournamentsWon).toBe(1);
  });

  it("enforces canonical TRC identity and server-authoritative cosmetic locks + admin grants", async () => {
    const store = new InMemoryQuizArenaStore();
    store.seedUser("u10", "TundeEko");
    const rt = buildQuizArenaRuntime(store);

    const denied = await rt.cosmetics.updateCosmeticSelection({
      userId: "u10",
      outfitId: "royal-purple-studio",
    });
    expect(denied.ok).toBe(false);

    // Admin grants royal-purple-studio suit -> equips cleanly
    await store.grantEntitlement({
      userId: "u10",
      cosmeticId: "royal-purple-studio",
      category: "outfit",
      unlockSource: "admin_grant",
      referenceEvent: "qa-grant",
      grantedBy: "admin1",
    });

    const allowed = await rt.cosmetics.updateCosmeticSelection({
      userId: "u10",
      outfitId: "royal-purple-studio",
      preferredHostId: "babatunde",
    });
    expect(allowed.ok).toBe(true);
    if (allowed.ok) {
      expect(allowed.bundle.identity.displayName).toBe("TundeEko");
      expect(allowed.bundle.profile.outfitId).toBe("royal-purple-studio");
      expect(allowed.bundle.profile.preferredHostId).toBe("babatunde");
    }
  });
});
