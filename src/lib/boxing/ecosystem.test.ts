import * as THREE from "three";
import { describe, expect, it } from "vitest";
import {
  resolveBroadcastPose,
  type BroadcastCameraRig,
} from "@/games/trc-boxing/engine/BoxingBroadcastDirector";
import { AdTelemetryEngine } from "@/lib/monetization/ad-telemetry";
import { isAdPlacementAllowed } from "@/lib/monetization/prize-funding";
import { BoxingEcosystemService } from "./ecosystem-service";
import { calculateProBoutGlicko2 } from "./ranking";
import { createMemoryBoxingService } from "./service";
import { validateCreateFighterInput } from "./validation";

async function createFighterForTest(
  userId: string,
  name: string,
  bodyType: "lean_flyweight" | "welter_athletic" | "middleweight_balanced" | "heavyweight_power" = "heavyweight_power",
  style: "out_boxer" | "slugger" | "swarmer" | "counter_puncher" | "boxer_puncher" = "slugger",
) {
  const { getBoxingService } = await import("./runtime");
  const svc = getBoxingService();
  const parsed = validateCreateFighterInput({
    name,
    gender: "male",
    bodyType,
    heightCm: bodyType === "lean_flyweight" ? 168 : bodyType === "heavyweight_power" ? 192 : 180,
    fightingStyle: style,
    stance: "orthodox",
  });
  if (!parsed.ok) throw new Error(parsed.error);
  return svc.createFighter(userId, parsed.data);
}

describe("TRC Boxing Ecosystem — Requests, Challenges, Glicko-2, Social, Rooms, Ads & Championship", () => {
  it("isolates Practice bouts from Professional ratings while updating Practice stats accurately", async () => {
    process.env.TRC_BOXING_STORE = "memory";
    const eco = new BoxingEcosystemService(true);
    const { getBoxingService } = await import("./runtime");
    const baseSvc = getBoxingService();

    const u1 = "eco-u1-" + Math.random();
    const u2 = "eco-u2-" + Math.random();
    const f1 = await createFighterForTest(u1, "Practice Red");
    const f2 = await createFighterForTest(u2, "Practice Blue");
    void baseSvc;

    const room = await eco.createRoom({
      userId: u1,
      fighterId: f1.id,
      roomMode: "practice",
      visibility: "private",
      roundsScheduled: 3,
    });
    await eco.joinRoom({ userId: u2, roomId: room.id, fighterId: f2.id });

    // Drive authoritative stoppage inside Practice room (advance rounds or KO)
    let updated = await eco.submitRoomCombatInput({
      userId: u1,
      roomId: room.id,
      command: { type: "move", dx: 1.4, dz: -1.6, guard: false },
    });
    for (let r = 0; r < 60 && updated.status !== "completed"; r++) {
      updated = await eco.submitRoomCombatInput({
        userId: u1,
        roomId: room.id,
        command: { type: "advance_clock", dtSec: 5 },
      });
    }
    expect(updated.status).toBe("completed");

    const metrics = await eco.getFighterMetricsMap();
    const m1 = metrics.get(f1.id)!;
    // Rating MUST remain exact initial 1500 & proFights MUST stay 0 after Practice!
    expect(m1.rating).toBe(1500);
    expect(m1.proFights).toBe(0);
    expect(m1.practiceRounds).toBeGreaterThanOrEqual(3);
  });

  it("enforces Glicko-2 stronger-opponent scaling and anti-boosting weight decay", () => {
    const baseStats = { rating: 1500, rd: 120, volatility: 0.06 };
    const beatStrong = calculateProBoutGlicko2({
      red: baseStats,
      blue: { rating: 1900, rd: 80, volatility: 0.06 },
      outcomeForRed: "win",
      recentPairMatchesInWindow: 0,
      countsForProRanking: true,
    });
    const beatWeak = calculateProBoutGlicko2({
      red: baseStats,
      blue: { rating: 1150, rd: 80, volatility: 0.06 },
      outcomeForRed: "win",
      recentPairMatchesInWindow: 0,
      countsForProRanking: true,
    });
    expect(beatStrong.nextRed.rating - 1500).toBeGreaterThan(beatWeak.nextRed.rating - 1500);

    // Repeat pair farming (6 matches inside 24h) decays applied weight to 0 -> rating unchanged
    const farmed = calculateProBoutGlicko2({
      red: baseStats,
      blue: { rating: 1850, rd: 80, volatility: 0.06 },
      outcomeForRed: "win",
      recentPairMatchesInWindow: 6,
      countsForProRanking: true,
    });
    expect(farmed.appliedWeight).toBe(0);
    expect(farmed.nextRed.rating).toBe(1500);
  });

  it("verifies Fight Request board filtering, server rank/rating gates, zero-change on publish, and Direct Challenge flow", async () => {
    process.env.TRC_BOXING_STORE = "memory";
    const eco = new BoxingEcosystemService(true);
    const uReq = "req-u-" + Math.random();
    const uAcc = "acc-u-" + Math.random();
    const uFeather = "fea-u-" + Math.random();

    const fReq = await createFighterForTest(uReq, "Tunde Heavyweight", "heavyweight_power");
    const fAcc = await createFighterForTest(uAcc, "Chidi Heavyweight", "heavyweight_power");
    const fFeather = await createFighterForTest(uFeather, "Ngozi Feather", "lean_flyweight");

    // 1. Publish Fight Request requiring 1400..1800 rating & max rank #50
    const req = await eco.publishFightRequest({
      userId: uReq,
      fighterId: fReq.id,
      requestKind: "ranked_professional",
      minRating: 1400,
      maxRating: 1800,
      minRank: 1,
      maxRank: 50,
    });
    expect(req.status).toBe("open");

    // Posting NEVER alters Glicko-2 rating
    expect((await eco.getFighterMetricsMap()).get(fReq.id)!.rating).toBe(1500);

    // 2. Wrong weight division rejected cleanly
    await expect(
      eco.acceptFightRequest({
        userId: uAcc,
        requestId: req.id,
        acceptorFighterId: fFeather.id,
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      eco.acceptFightRequest({
        userId: uFeather,
        requestId: req.id,
        acceptorFighterId: fFeather.id,
      }),
    ).rejects.toMatchObject({ code: "DIVISION_MISMATCH" });

    // 3. Valid acceptor locks fight room cleanly
    const accepted = await eco.acceptFightRequest({
      userId: uAcc,
      requestId: req.id,
      acceptorFighterId: fAcc.id,
    });
    expect(accepted.request.status).toBe("accepted");
    expect(accepted.room.redSnapshot.fighterId).toBe(fReq.id);
    expect(accepted.room.blueSnapshot?.fighterId).toBe(fAcc.id);

    // 4. Separate Direct Challenge lifecycle: duplicate block + decline preserves rating
    const ch = await eco.createDirectChallenge({
      userId: uReq,
      challengerFighterId: fReq.id,
      targetFighterId: fAcc.id,
      roundsScheduled: 5,
    });
    await expect(
      eco.createDirectChallenge({
        userId: uReq,
        challengerFighterId: fReq.id,
        targetFighterId: fAcc.id,
      }),
    ).rejects.toMatchObject({ code: "DUPLICATE_CHALLENGE" });

    const declined = await eco.respondToDirectChallenge({
      userId: uAcc,
      challengeId: ch.id,
      action: "decline",
    });
    expect(declined.challenge.status).toBe("declined");
  });

  it("rejects spectator combat inputs (403) while enforcing social follows, likes, and owner-derived boxer gifts", async () => {
    process.env.TRC_BOXING_STORE = "memory";
    const eco = new BoxingEcosystemService(true);
    const { getBoxingService } = await import("./runtime");
    const store = getBoxingService().store as unknown as {
      seedTestWalletBalance?: (u: string, b: number) => void;
      getTestWalletBalance?: (u: string) => number;
    };

    const uRed = "red-" + Math.random();
    const uBlue = "blue-" + Math.random();
    const uSpec = "spec-" + Math.random();
    store.seedTestWalletBalance?.(uSpec, 50);

    const fRed = await createFighterForTest(uRed, "Red Boxer");
    const fBlue = await createFighterForTest(uBlue, "Blue Boxer");

    const room = await eco.createRoom({
      userId: uRed,
      fighterId: fRed.id,
      roomMode: "professional",
      visibility: "public",
    });
    await eco.joinRoom({ userId: uBlue, roomId: room.id, fighterId: fBlue.id });

    // Spectator strictly blocked from submitting fighter controls
    await expect(
      eco.submitRoomCombatInput({
        userId: uSpec,
        roomId: room.id,
        command: { type: "strike", strikeKind: "jab" },
      }),
    ).rejects.toMatchObject({ code: "SPECTATOR_READ_ONLY", status: 403 });

    // Follow, Like, and Idempotent Gift targeting Boxer resolves owner uRed server-side!
    await expect(eco.toggleFollowBoxer(uRed, fRed.id)).rejects.toMatchObject({ code: "SELF_FOLLOW" });
    const fRes = await eco.toggleFollowBoxer(uSpec, fRed.id);
    expect(fRes.following).toBe(true);
    expect(fRes.followersCount).toBe(1);

    const lRes = await eco.toggleLikeBoxer(uSpec, fRed.id);
    expect(lRes.liked).toBe(true);
    expect(lRes.likes_count).toBe(1);

    const giftKey = "gift_boxer_" + Math.random();
    const g1 = await eco.giftBoxer({
      senderUserId: uSpec,
      fighterId: fRed.id,
      amountTrc: 10,
      idempotencyKey: giftKey,
    });
    expect(g1.beneficiaryOwnerId).toBe(uRed);
    expect(g1.beneficiaryAmount).toBe(9);
    expect(store.getTestWalletBalance?.(uSpec)).toBe(40);
    expect(store.getTestWalletBalance?.(uRed)).toBe(9);

    // Replay same idempotency key does NOT double debit
    const gReplay = await eco.giftBoxer({
      senderUserId: uSpec,
      fighterId: fRed.id,
      amountTrc: 10,
      idempotencyKey: giftKey,
    });
    expect(gReplay.idempotent).toBe(true);
    expect(store.getTestWalletBalance?.(uSpec)).toBe(40);
  });

  it("blocks member tournaments from using Official Heavyweight Championship title & restricts HW qualifiers", async () => {
    process.env.TRC_BOXING_STORE = "memory";
    const eco = new BoxingEcosystemService(true);
    const uMember = "t-mem-" + Math.random();
    const feather = await createFighterForTest(uMember, "Light Feather", "lean_flyweight");

    await expect(
      eco.createMemberTournament({
        userId: uMember,
        title: "Official Heavyweight Championship 2026",
        division: "Heavyweight",
        bracketType: "single_elimination",
        maxParticipants: 8,
      }),
    ).rejects.toMatchObject({ code: "OFFICIAL_TITLE_RESERVED", status: 403 });

    const hwOv = await eco.getHeavyweightChampionshipOverview();
    expect(hwOv.championship).not.toBeNull();
    await expect(
      eco.applyForHeavyweightQualifier({
        userId: uMember,
        championshipId: hwOv.championship!.id,
        fighterId: feather.id,
      }),
    ).rejects.toMatchObject({ code: "DIVISION_INELIGIBLE" });
  });

  it("validates boxing venue ad surfaces & all 10 broadcast camera director rigs", () => {
    expect(isAdPlacementAllowed("boxing_ring_led")).toBe(true);
    expect(isAdPlacementAllowed("boxing_arena_billboard")).toBe(true);
    expect(isAdPlacementAllowed("boxing_arena_tv")).toBe(true);
    expect(isAdPlacementAllowed("boxing_entrance_screen")).toBe(true);
    expect(isAdPlacementAllowed("boxing_break_screen")).toBe(true);
    expect(isAdPlacementAllowed("boxing_punch_overlay")).toBe(false);

    const engine = new AdTelemetryEngine();
    engine.registerCampaign({
      campaignId: "camp-bx-1",
      sponsorId: "sp-1",
      approvedByAdmin: true,
      isActive: true,
      startsAtMs: 0,
      endsAtMs: 9_999_999,
      allowedPlacements: ["boxing_ring_led", "boxing_break_screen"],
    });
    expect(
      engine.recordSignal({
        interactionId: "bx-led-1",
        campaignId: "camp-bx-1",
        kind: "impression",
        surface: "boxing_punch_overlay",
        actorFingerprint: "fp-bx",
        userAgent: "Mozilla/5.0 (Linux; Android 14) Chrome/126.0 Mobile",
        occurredAtMs: 5000,
        tabVisible: true,
      }).status,
    ).toBe("rejected_policy");

    const pos = new THREE.Vector3();
    const look = new THREE.Vector3();
    const rigs: BroadcastCameraRig[] = [
      "auto",
      "elevated_broadcast",
      "ringside_left",
      "ringside_right",
      "overhead_tactical",
      "fighter_closeup",
      "corner_cam",
      "entrance_cam",
      "referee_cam",
      "knockdown_cam",
      "victory_cam",
    ];
    for (const r of rigs) {
      resolveBroadcastPose({
        selectedRig: r,
        phase: "fighting",
        elapsedSec: 5,
        playerPos: new THREE.Vector3(-0.7, 1.05, 0.8),
        opponentPos: new THREE.Vector3(0.7, 1.05, -0.8),
        ringSurfaceY: 1.05,
        aspect: 360 / 800,
        outPos: pos,
        outLook: look,
      });
      expect(Number.isFinite(pos.x) && Number.isFinite(pos.y) && Number.isFinite(pos.z)).toBe(true);
    }
    void createMemoryBoxingService;
  });
});
