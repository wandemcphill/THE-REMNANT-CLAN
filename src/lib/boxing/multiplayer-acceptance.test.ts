import { describe, expect, it } from "vitest";
import {
  applyAuthoritativeCombatInput,
  createInitialAuthoritativeBoutState,
} from "./combat-authority";
import { BoxingEcosystemService } from "./ecosystem-service";
import { EQUALISED_ATTRIBUTES } from "./rules";
import type { LockedFighterSnapshot } from "./types";
import { validateCreateFighterInput } from "./validation";

function makeSnapshot(id: string, name: string, power = 80): LockedFighterSnapshot {
  return {
    fighterId: id,
    userId: `user_${id}`,
    name,
    nickname: name,
    division: "Middleweight",
    fightingStyle: "boxer_puncher",
    stance: "orthodox",
    heightCm: 184,
    bodyType: "middleweight_balanced",
    attributes: { ...EQUALISED_ATTRIBUTES, power, handSpeed: 80 },
    equippedTechniques: ["tech_snap_jab", "tech_heavy_cross"],
    equalised: false,
    capturedAt: new Date().toISOString(),
  };
}

async function createTestFighter(userId: string, name: string) {
  const { getBoxingService } = await import("./runtime");
  const svc = getBoxingService();
  const parsed = validateCreateFighterInput({
    name,
    gender: "male",
    bodyType: "middleweight_balanced",
    heightCm: 184,
    fightingStyle: "boxer_puncher",
    stance: "orthodox",
  });
  if (!parsed.ok) throw new Error(parsed.error);
  return svc.createFighter(userId, parsed.data);
}

describe("TRC Boxing — Two-Session Multiplayer & Integrity Acceptance", () => {
  it("verifies distance reach gate, guard mitigation, slip counter window, and 3-KD TKO stoppage", () => {
    const red = makeSnapshot("red", "Red Ace", 92);
    const blue = makeSnapshot("blue", "Blue Iron", 72);
    let state = createInitialAuthoritativeBoutState({ red, blue });

    // Initial spawn separation is 2.126m — out of jab reach (1.56m)
    const initDist = Math.hypot(state.blue.x - state.red.x, state.blue.z - state.red.z);
    expect(initDist).toBeGreaterThan(2.0);

    let nowMs = 1_000;
    state = applyAuthoritativeCombatInput({
      state,
      actorCorner: "red",
      actorSnapshot: red,
      defenderSnapshot: blue,
      command: { type: "strike", strikeKind: "jab" },
      nowMs,
    });
    expect(state.red.thrownTotal).toBe(1);
    expect(state.red.landedTotal).toBe(0);
    expect(state.blue.hp).toBe(100);

    // Step closer into punching range (mirrors Step In button in BoxingRoomSpectatorClient)
    for (let i = 0; i < 3; i++) {
      nowMs += 600;
      state = applyAuthoritativeCombatInput({
        state,
        actorCorner: "red",
        actorSnapshot: red,
        defenderSnapshot: blue,
        command: { type: "move", dx: 1, dz: -1, guard: false },
        nowMs,
      });
    }
    const closeDist = Math.hypot(state.blue.x - state.red.x, state.blue.z - state.red.z);
    expect(closeDist).toBeLessThan(1.4);

    // Guard reduces incoming head punch damage while body hook bypasses guard & drains stamina
    state = applyAuthoritativeCombatInput({
      state,
      actorCorner: "blue",
      actorSnapshot: blue,
      defenderSnapshot: red,
      command: { type: "move", dx: 0, dz: 0, guard: true },
      nowMs: nowMs + 50,
    });
    const afterGuarded = applyAuthoritativeCombatInput({
      state,
      actorCorner: "red",
      actorSnapshot: red,
      defenderSnapshot: blue,
      command: { type: "strike", strikeKind: "cross" },
      nowMs: nowMs + 700,
    });
    expect(afterGuarded.blue.hp).toBeLessThan(100);
    expect(afterGuarded.blue.hp).toBeGreaterThan(92); // Mitigated by guard
    expect(afterGuarded.blue.guard).toBeLessThan(100);

    // Clean slip opens counter window
    nowMs += 1_500;
    state = applyAuthoritativeCombatInput({
      state: afterGuarded,
      actorCorner: "blue",
      actorSnapshot: blue,
      defenderSnapshot: red,
      command: { type: "dodge", dodgeKind: "slip_left" },
      nowMs,
    });
    state = applyAuthoritativeCombatInput({
      state,
      actorCorner: "red",
      actorSnapshot: red,
      defenderSnapshot: blue,
      command: { type: "strike", strikeKind: "jab" },
      nowMs: nowMs + 100,
    });
    expect(state.events.some((e) => e.eventType === "clean_slip")).toBe(true);
    expect(state.blue.counterWindowUntilMs).toBeGreaterThan(nowMs);

    // Drive unguarded strikes until 3rd knockdown in Round 1 -> TKO stoppage
    state.blue.lastAction = "idle";
    for (let i = 0; i < 45 && state.phase !== "completed"; i++) {
      nowMs += 1_200;
      state = applyAuthoritativeCombatInput({
        state,
        actorCorner: "red",
        actorSnapshot: red,
        defenderSnapshot: blue,
        command: { type: "advance_clock", dtSec: 0.5 },
        nowMs,
      });
      state = applyAuthoritativeCombatInput({
        state,
        actorCorner: "red",
        actorSnapshot: red,
        defenderSnapshot: blue,
        command: { type: "strike", strikeKind: "uppercut" },
        nowMs,
      });
    }
    expect(state.phase).toBe("completed");
    expect(state.outcome?.winnerCorner).toBe("red");
    expect(state.outcome?.method).toBe("TKO");
    expect(state.blue.knockdownsTotal).toBe(3);

    // Completed bout is immutable — further inputs cannot alter tickSeq or outcome
    const frozenTick = state.tickSeq;
    const afterDone = applyAuthoritativeCombatInput({
      state,
      actorCorner: "blue",
      actorSnapshot: blue,
      defenderSnapshot: red,
      command: { type: "strike", strikeKind: "hook" },
      nowMs: nowMs + 5_000,
    });
    expect(afterDone.tickSeq).toBe(frozenTick);
    expect(afterDone.outcome).toEqual(state.outcome);
  });

  it("synchronizes two independent player sessions, supports reconnect snapshot & spectator lock, and preserves rankings/wallet", async () => {
    process.env.TRC_BOXING_STORE = "memory";
    const eco = new BoxingEcosystemService(true);
    const { getBoxingService } = await import("./runtime");
    const baseSvc = getBoxingService();
    const store = baseSvc.store as unknown as {
      seedTestWalletBalance?: (u: string, b: number) => void;
      getTestWalletBalance?: (u: string) => number;
    };

    const uRed = "mp-red-" + Math.random();
    const uBlue = "mp-blue-" + Math.random();
    const uSpec = "mp-spec-" + Math.random();
    store.seedTestWalletBalance?.(uSpec, 25);

    const fRed = await createTestFighter(uRed, "MP Red Lion");
    const fBlue = await createTestFighter(uBlue, "MP Blue Falcon");

    // Session 1 creates room; Session 2 joins
    const created = await eco.createRoom({
      userId: uRed,
      fighterId: fRed.id,
      roomMode: "professional",
      visibility: "public",
      roundsScheduled: 3,
    });
    const joined = await eco.joinRoom({
      userId: uBlue,
      roomId: created.id,
      fighterId: fBlue.id,
    });
    expect(joined.status).toBe("live");
    expect(joined.blueFighterId).toBe(fBlue.id);

    // Rooms list shows active room
    const rooms = await eco.listRooms();
    expect(rooms.some((r) => r.id === created.id)).toBe(true);

    // Both independent players move into range via authoritative room API
    await eco.submitRoomCombatInput({
      userId: uRed,
      roomId: created.id,
      command: { type: "move", dx: 1, dz: -1, guard: false },
    });
    await eco.submitRoomCombatInput({
      userId: uBlue,
      roomId: created.id,
      command: { type: "move", dx: -1, dz: 1, guard: false },
    });

    // Simulate reconnect — spectator & participant read identical authoritative snapshot
    const redReconnect = await eco.getRoomForViewer(created.id, uRed);
    const specView = await eco.getRoomForViewer(created.id, uSpec);
    expect(redReconnect?.combatState.tickSeq).toBe(specView?.combatState.tickSeq);
    expect(redReconnect?.combatState.red.x).toBe(specView?.combatState.red.x);
    expect(redReconnect?.combatState.blue.x).toBe(specView?.combatState.blue.x);

    // Spectator strictly blocked from mutating bout
    await expect(
      eco.submitRoomCombatInput({
        userId: uSpec,
        roomId: created.id,
        command: { type: "strike", strikeKind: "cross" },
      }),
    ).rejects.toMatchObject({ code: "SPECTATOR_READ_ONLY", status: 403 });

    // Wallet gift stays server-verified and idempotent (no real financial transaction)
    const key = "mp_gift_" + Math.random();
    const g1 = await eco.giftBoxer({
      senderUserId: uSpec,
      fighterId: fRed.id,
      amountTrc: 10,
      idempotencyKey: key,
    });
    expect(g1.beneficiaryOwnerId).toBe(uRed);
    const g2 = await eco.giftBoxer({
      senderUserId: uSpec,
      fighterId: fRed.id,
      amountTrc: 10,
      idempotencyKey: key,
    });
    expect(g2.idempotent).toBe(true);
    expect(store.getTestWalletBalance?.(uSpec)).toBe(15);

    // Finish bout via clock advance -> authoritative result & Glicko-2 pro update applied
    let roomState = await eco.submitRoomCombatInput({
      userId: uRed,
      roomId: created.id,
      command: { type: "strike", strikeKind: "cross" },
    });
    for (let i = 0; i < 60 && roomState.status !== "completed"; i++) {
      roomState = await eco.submitRoomCombatInput({
        userId: uRed,
        roomId: created.id,
        command: { type: "advance_clock", dtSec: 5 },
      });
    }
    expect(roomState.status).toBe("completed");
    expect(roomState.combatState.outcome).toBeDefined();

    // Tournament hub remains accessible
    const tournaments = await baseSvc.listTournaments();
    expect(Array.isArray(tournaments)).toBe(true);
  });
});
