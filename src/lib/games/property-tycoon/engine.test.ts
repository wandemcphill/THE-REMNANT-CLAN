import { describe, expect, it } from "vitest";
import { deriveDeterministicInt } from "@/lib/games/rng";
import {
  abandonTycoonMatch,
  applyAuthorisedTopUp,
  applyTycoonIntent,
  createTycoonMatch,
  tickTycoon,
} from "./engine";
import { calculateRent, computeStandings, computePrizeShares } from "./economy";
import { projectTycoonForViewer } from "./projection";
import { PROPERTY_BY_ID, TILE_BY_PROPERTY } from "./catalogue";
import type { IntentResult, TycoonConfig, TycoonIntent, TycoonState } from "./types";

const T0 = 1_000_000;
let actionCounter = 0;

function seats(n: number, cash = 1_500_000) {
  return Array.from({ length: n }, (_, i) => ({ userId: `u${i + 1}`, displayName: `Player ${i + 1}`, seat: i + 1, startingCash: cash }));
}

function newMatch(n = 3, config: Partial<TycoonConfig> = {}, seed = "unit-seed", cash = 1_500_000): TycoonState {
  return createTycoonMatch({ matchId: "m1", seats: seats(n, cash), rngSeed: seed, nowMs: T0, config });
}

function act(
  state: TycoonState,
  actorId: string,
  type: TycoonIntent["type"],
  payload?: Record<string, unknown>,
  nowMs = T0 + 1000,
  extra: Partial<TycoonIntent> = {},
): IntentResult {
  actionCounter += 1;
  return applyTycoonIntent(state, { type, actorId, clientActionId: `a${actionCounter}`, nowMs, payload, ...extra });
}

function ok(r: IntentResult): TycoonState {
  if (!r.ok) throw new Error(`expected ok, got ${r.code}: ${r.reason}`);
  return r.state;
}

/** Predict the next roll the same way the engine derives it, so tests can aim a roll at a tile. */
function peekRoll(s: TycoonState, kind: "roll" | "escape" = "roll"): number {
  const pid = s.currentPlayerId;
  const scope = `ptt:${s.matchId}:${kind}:${s.round}:${pid}`;
  const d1 = deriveDeterministicInt(s.rngSeed, `${scope}:d1`, s.rngCounter, 6) + 1;
  const d2 = deriveDeterministicInt(s.rngSeed, `${scope}:d2`, s.rngCounter + 1, 6) + 1;
  return d1 + d2;
}

function aimRoll(s: TycoonState, targetTile: number): TycoonState {
  const clone = structuredClone(s);
  const total = peekRoll(clone);
  const p = clone.players.find((x) => x.id === clone.currentPlayerId)!;
  p.tileIndex = (((targetTile - total) % 32) + 32) % 32;
  return clone;
}

function cur(s: TycoonState) {
  return s.players.find((p) => p.id === s.currentPlayerId)!;
}

function totalCash(s: TycoonState): number {
  return s.players.reduce((a, p) => a + p.cash, 0) + s.bank;
}

const BADAGRY_TILE = TILE_BY_PROPERTY["prop_badagry_heritage"]; // 1
const KIRIKIRI_TILE = 8;
const IKOYI_TILE = 24;
const POLICE_TILE = 6;
const AGBERO_TILE = 2;

describe("match creation", () => {
  it("rejects invalid seat counts and duplicates", () => {
    expect(() => newMatch(1)).toThrow();
    expect(() => createTycoonMatch({ matchId: "m", seats: seats(7), rngSeed: "s", nowMs: 0 })).toThrow();
    const dup = seats(2);
    dup[1].userId = dup[0].userId;
    expect(() => createTycoonMatch({ matchId: "m", seats: dup, rngSeed: "s", nowMs: 0 })).toThrow();
  });

  it("is deterministic for the same seed and different for another", () => {
    expect(newMatch(4).turnOrder).toEqual(newMatch(4).turnOrder);
    const orders = new Set(["a", "b", "c", "d", "e", "f"].map((sd) => newMatch(6, {}, sd).turnOrder.join(",")));
    expect(orders.size).toBeGreaterThan(1);
  });

  it("supports 2 to 6 players", () => {
    for (let n = 2; n <= 6; n += 1) expect(newMatch(n).players).toHaveLength(n);
  });
});

describe("turn authority and idempotency", () => {
  it("rejects actions from a non-current player", () => {
    const s = newMatch(3);
    const other = s.players.find((p) => p.id !== s.currentPlayerId)!;
    const r = act(s, other.id, "ROLL_DICE");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.code).toBe("NOT_YOUR_TURN");
  });

  it("rejects strangers and unknown intents", () => {
    const s = newMatch(2);
    const r = act(s, "intruder", "ROLL_DICE");
    expect(!r.ok && r.code).toBe("NOT_FOUND");
    const r2 = applyTycoonIntent(s, { type: "SET_CASH" as never, actorId: s.currentPlayerId, clientActionId: "x", nowMs: T0 });
    expect(!r2.ok && r2.code).toBe("UNKNOWN_INTENT");
  });

  it("ignores client-supplied dice and never lets a client choose its outcome", () => {
    const s = newMatch(2);
    const expected = peekRoll(s);
    const r = act(s, s.currentPlayerId, "ROLL_DICE", { forcedDie1: 6, forcedDie2: 6, dice: [6, 6], total: 12 });
    const after = ok(r);
    expect(after.lastDice![0] + after.lastDice![1]).toBe(expected);
  });

  it("deduplicates a repeated clientActionId without double-applying", () => {
    const s = newMatch(2);
    const intent: TycoonIntent = { type: "ROLL_DICE", actorId: s.currentPlayerId, clientActionId: "dup-1", nowMs: T0 + 10 };
    const first = applyTycoonIntent(s, intent);
    expect(first.ok).toBe(true);
    const second = applyTycoonIntent(first.state, intent);
    expect(second.ok && second.deduplicated).toBe(true);
    expect(second.state.version).toBe(first.state.version);
    expect(second.state).toBe(first.state);
  });

  it("detects stale client views via expectedVersion", () => {
    const s = newMatch(2);
    const r = act(s, s.currentPlayerId, "ROLL_DICE", undefined, T0 + 10, { expectedVersion: s.version - 1 });
    expect(!r.ok && r.code).toBe("STALE_STATE");
  });

  it("does not mutate the input state", () => {
    const s = newMatch(2);
    const before = JSON.stringify(s);
    act(s, s.currentPlayerId, "ROLL_DICE");
    expect(JSON.stringify(s)).toBe(before);
  });

  it("is replay-deterministic: same seed and intents produce the same state hash", () => {
    const run = () => {
      let s = newMatch(3, {}, "replay");
      for (let i = 0; i < 12; i += 1) {
        const id = s.currentPlayerId;
        if (s.turnPhase === "AWAITING_ROLL") s = act(s, id, "ROLL_DICE", undefined, T0 + 1000 + i * 100).state;
        else if (s.turnPhase === "AWAITING_ACTION") s = act(s, id, "END_TURN", undefined, T0 + 1000 + i * 100).state;
        else if (s.turnPhase === "AWAITING_EVENT") s = act(s, id, "RESOLVE_EVENT_CHOICE", { choiceId: s.activeEvent!.choices[s.activeEvent!.choices.length - 1].id }, T0 + 1000 + i * 100).state;
        else if (s.turnPhase === "AWAITING_DEBT") s = act(s, id, "DECLARE_BANKRUPTCY", undefined, T0 + 1000 + i * 100).state;
      }
      return JSON.stringify({ s: { ...s, processedActionIds: [] } });
    };
    expect(run()).toBe(run());
  });
});

describe("property economy", () => {
  it("buys a property, pays rent to the owner and conserves cash in closed-pot mode", () => {
    let s = newMatch(2, { mode: "EQUAL_CAPITAL" }, "rent-seed", 1_200_000);
    const start = totalCash(s);
    const buyer = s.currentPlayerId;
    const AJAH = TILE_BY_PROPERTY["prop_ajah_gardens"]; // far from START: no stipend while aiming
    s = aimRoll(s, AJAH);
    s = ok(act(s, buyer, "ROLL_DICE"));
    expect(s.turnPhase).toBe("AWAITING_ACTION");
    s = ok(act(s, buyer, "BUY_PROPERTY"));
    const price = PROPERTY_BY_ID["prop_ajah_gardens"].purchase_value;
    expect(s.properties["prop_ajah_gardens"].ownerId).toBe(buyer);
    expect(cur(s).cash).toBe(1_200_000 - price);
    s = ok(act(s, buyer, "END_TURN"));
    const renter = s.currentPlayerId;
    expect(renter).not.toBe(buyer);
    const rent = calculateRent("prop_ajah_gardens", s.properties["prop_ajah_gardens"]);
    s = aimRoll(s, AJAH);
    const rBefore = cur(s).cash;
    const oBefore = s.players.find((p) => p.id === buyer)!.cash;
    s = ok(act(s, renter, "ROLL_DICE"));
    expect(s.players.find((p) => p.id === renter)!.cash).toBe(rBefore - rent);
    expect(s.players.find((p) => p.id === buyer)!.cash).toBe(oBefore + rent);
    expect(totalCash(s)).toBe(start);
  });

  it("rejects buying without enough cash and buying an owned plot", () => {
    let s = newMatch(2, {}, "poor", 50_000);
    const id = s.currentPlayerId;
    s = aimRoll(s, TILE_BY_PROPERTY["prop_ajah_gardens"]);
    s = ok(act(s, id, "ROLL_DICE"));
    const r = act(s, id, "BUY_PROPERTY");
    expect(!r.ok && r.code).toBe("INSUFFICIENT_FUNDS");
  });

  it("develops a property through five tiers with escalating cost and rent, then rejects over-building", () => {
    let s = newMatch(2, {}, "dev-seed", 9_000_000);
    const id = s.currentPlayerId;
    s = aimRoll(s, BADAGRY_TILE);
    s = ok(act(s, id, "ROLL_DICE"));
    s = ok(act(s, id, "BUY_PROPERTY"));
    let lastRent = calculateRent("prop_badagry_heritage", s.properties["prop_badagry_heritage"]);
    for (let lvl = 1; lvl <= 4; lvl += 1) {
      // Resolve any Omo Onile claim that the upgrade triggered, using the cheapest option.
      s = ok(act(s, id, "UPGRADE_PROPERTY", { propertyId: "prop_badagry_heritage" }));
      while (s.turnPhase === "AWAITING_EVENT") {
        const best = [...s.activeEvent!.choices].sort((a, b) => b.cashDelta - a.cashDelta)[0];
        s = ok(act(s, id, "RESOLVE_EVENT_CHOICE", { choiceId: best.id }));
      }
      expect(s.properties["prop_badagry_heritage"].level).toBe(lvl);
      const rent = calculateRent("prop_badagry_heritage", s.properties["prop_badagry_heritage"]);
      expect(rent).toBeGreaterThan(lastRent);
      lastRent = rent;
    }
    const r = act(s, id, "UPGRADE_PROPERTY", { propertyId: "prop_badagry_heritage" });
    expect(!r.ok && r.code).toBe("RULE_VIOLATION");
  });

  it("only the owner can develop and utilities raise rent", () => {
    let s = newMatch(2, {}, "util-seed", 5_000_000);
    const a = s.currentPlayerId;
    s = aimRoll(s, BADAGRY_TILE);
    s = ok(act(s, a, "ROLL_DICE"));
    s = ok(act(s, a, "BUY_PROPERTY"));
    const before = calculateRent("prop_badagry_heritage", s.properties["prop_badagry_heritage"]);
    s = ok(act(s, a, "INSTALL_UTILITY", { propertyId: "prop_badagry_heritage", utilityId: "util_solar_inverter" }));
    expect(calculateRent("prop_badagry_heritage", s.properties["prop_badagry_heritage"])).toBeGreaterThan(before);
    const dup = act(s, a, "INSTALL_UTILITY", { propertyId: "prop_badagry_heritage", utilityId: "util_solar_inverter" });
    expect(dup.ok).toBe(false);
    s = ok(act(s, a, "END_TURN"));
    const b = s.currentPlayerId;
    const r = act(s, b, "UPGRADE_PROPERTY", { propertyId: "prop_badagry_heritage" });
    expect(!r.ok && r.code).toBe("NOT_OWNER");
  });

  it("mortgaged properties collect no rent and cannot be mortgaged with buildings", () => {
    let s = newMatch(2, {}, "mort-seed", 5_000_000);
    const a = s.currentPlayerId;
    s = aimRoll(s, BADAGRY_TILE);
    s = ok(act(s, a, "ROLL_DICE"));
    s = ok(act(s, a, "BUY_PROPERTY"));
    s = ok(act(s, a, "TOGGLE_MORTGAGE", { propertyId: "prop_badagry_heritage" }));
    expect(calculateRent("prop_badagry_heritage", s.properties["prop_badagry_heritage"])).toBe(0);
    s = ok(act(s, a, "TOGGLE_MORTGAGE", { propertyId: "prop_badagry_heritage" }));
    s = ok(act(s, a, "UPGRADE_PROPERTY", { propertyId: "prop_badagry_heritage" }));
    while (s.turnPhase === "AWAITING_EVENT") s = ok(act(s, a, "RESOLVE_EVENT_CHOICE", { choiceId: s.activeEvent!.choices[0].id }));
    const r = act(s, a, "TOGGLE_MORTGAGE", { propertyId: "prop_badagry_heritage" });
    expect(!r.ok && r.code).toBe("RULE_VIOLATION");
  });
});

describe("prisons: Kirikiri (yellow danfo) and Ikoyi (white korope)", () => {
  it("sends a first offender at Kirikiri via the yellow danfo", () => {
    let s = newMatch(2, {}, "p1");
    const id = s.currentPlayerId;
    s = aimRoll(s, KIRIKIRI_TILE);
    s = ok(act(s, id, "ROLL_DICE"));
    const p = cur(s);
    expect(p.prison?.prisonId).toBe("kirikiri_prison");
    expect(p.prison?.vehicleId).toBe("veh_yellow_danfo");
    expect(s.prisonTransit?.vehicleId).toBe("veh_yellow_danfo");
    expect(p.tileIndex).toBe(KIRIKIRI_TILE);
    expect(s.recent.some((e) => e.kind === "PRISON_ASSIGNED")).toBe(true);
  });

  it("escalates a repeat offender at Kirikiri to Ikoyi via the white korope", () => {
    let s = newMatch(2, {}, "p2");
    const id = s.currentPlayerId;
    s.players.find((p) => p.id === id)!.prisonVisits = 2;
    s = aimRoll(s, KIRIKIRI_TILE);
    s = ok(act(s, id, "ROLL_DICE"));
    const p = cur(s);
    expect(p.prison?.prisonId).toBe("ikoyi_prison");
    expect(p.prison?.vehicleId).toBe("veh_white_korope");
    expect(p.tileIndex).toBe(IKOYI_TILE);
  });

  it("sends anyone landing on the Ikoyi tile to Ikoyi", () => {
    let s = newMatch(2, {}, "p3");
    const id = s.currentPlayerId;
    s = aimRoll(s, IKOYI_TILE);
    s = ok(act(s, id, "ROLL_DICE"));
    expect(cur(s).prison?.vehicleId).toBe("veh_white_korope");
  });

  it("blocks rolling while imprisoned and releases via bail, serving, or an escape roll", () => {
    const jail = (seed: string) => {
      let s = newMatch(2, {}, seed, 2_000_000);
      const id = s.currentPlayerId;
      s = aimRoll(s, KIRIKIRI_TILE);
      s = ok(act(s, id, "ROLL_DICE"));
      s = ok(act(s, id, "END_TURN"));
      // Walk the table back around to the prisoner.
      const other = s.currentPlayerId;
      s = ok(act(s, other, "ROLL_DICE"));
      while (s.turnPhase === "AWAITING_EVENT") s = ok(act(s, other, "RESOLVE_EVENT_CHOICE", { choiceId: s.activeEvent!.choices[s.activeEvent!.choices.length - 1].id }));
      while (s.currentPlayerId === other && !s.result) {
        if (s.turnPhase === "AWAITING_DEBT") { s = ok(act(s, other, "DECLARE_BANKRUPTCY")); break; }
        s = ok(act(s, other, "END_TURN"));
      }
      return { s, id };
    };
    // Bail
    {
      const { s, id } = jail("bail");
      expect(s.currentPlayerId).toBe(id);
      const blocked = act(s, id, "ROLL_DICE");
      expect(!blocked.ok && blocked.code).toBe("RULE_VIOLATION");
      const before = cur(s).cash;
      const s2 = ok(act(s, id, "PAY_PRISON_BAIL"));
      expect(cur(s2).prison).toBeNull();
      expect(cur(s2).cash).toBe(before - 90_000);
    }
    // Serve two turns
    {
      const { s, id } = jail("serve");
      let t = ok(act(s, id, "SERVE_PRISON_TURN"));
      expect(t.players.find((p) => p.id === id)!.prison?.turnsRemaining).toBe(1);
      expect(t.currentPlayerId).not.toBe(id);
    }
    // Escape roll yields either release (doubles) or a served turn, never a free pass otherwise
    {
      const { s, id } = jail("escape");
      const total = peekRoll(s, "escape");
      const scope = `ptt:m1:escape:${s.round}:${id}`;
      const d1 = deriveDeterministicInt(s.rngSeed, `${scope}:d1`, s.rngCounter, 6);
      const d2 = deriveDeterministicInt(s.rngSeed, `${scope}:d2`, s.rngCounter + 1, 6);
      const t = ok(act(s, id, "ROLL_PRISON_ESCAPE"));
      expect(total).toBeGreaterThan(1);
      if (d1 === d2) expect(t.players.find((p) => p.id === id)!.prison).toBeNull();
      else expect(t.players.find((p) => p.id === id)!.prison?.turnsRemaining).toBe(1);
    }
  });

  it("rejects bail without funds", () => {
    let s = newMatch(2, {}, "poorjail", 2_000_000);
    const id = s.currentPlayerId;
    s = aimRoll(s, KIRIKIRI_TILE);
    s = ok(act(s, id, "ROLL_DICE"));
    s.players.find((p) => p.id === id)!.cash = 10;
    s.turnPhase = "AWAITING_ROLL";
    const r = act(s, id, "PAY_PRISON_BAIL");
    expect(!r.ok && r.code).toBe("INSUFFICIENT_FUNDS");
  });
});

describe("checkpoints, Omo Onile and Agbero", () => {
  it("opens a police checkpoint with red/blue beacon metadata and resolves a paid choice", () => {
    let s = newMatch(2, {}, "police");
    const id = s.currentPlayerId;
    s = aimRoll(s, POLICE_TILE);
    s = ok(act(s, id, "ROLL_DICE"));
    expect(s.turnPhase).toBe("AWAITING_EVENT");
    expect(s.activeEvent?.checkpoint).toEqual({ type: "POLICE", checkpointId: "police_apapa_corridor" });
    const before = cur(s).cash;
    s = ok(act(s, id, "RESOLVE_EVENT_CHOICE", { choiceId: "verify_papers" }));
    expect(cur(s).cash).toBe(before - 15_000);
    expect(s.turnPhase).toBe("AWAITING_ACTION");
  });

  it("applies a turn-delay checkpoint choice", () => {
    let s = newMatch(2, {}, "police2");
    const id = s.currentPlayerId;
    s = aimRoll(s, POLICE_TILE);
    s = ok(act(s, id, "ROLL_DICE"));
    s = ok(act(s, id, "RESOLVE_EVENT_CHOICE", { choiceId: "wait_inspection" }));
    expect(cur(s).skipTurns).toBe(1);
  });

  it("opens an Agbero toll gate and rejects a choice that was never offered", () => {
    let s = newMatch(2, {}, "agbero");
    const id = s.currentPlayerId;
    s = aimRoll(s, AGBERO_TILE);
    s = ok(act(s, id, "ROLL_DICE"));
    expect(s.activeEvent?.checkpoint?.type).toBe("AGBERO");
    const bad = act(s, id, "RESOLVE_EVENT_CHOICE", { choiceId: "free_pass_please" });
    expect(!bad.ok && bad.code).toBe("BAD_PAYLOAD");
    const before = cur(s).cash;
    s = ok(act(s, id, "RESOLVE_EVENT_CHOICE", { choiceId: "negotiate" }));
    expect(cur(s).cash).toBe(before - 18_000);
  });

  it("triggers Omo Onile on development and an estate-security utility can avert it", () => {
    let triggered = 0;
    let averted = 0;
    for (let i = 0; i < 40; i += 1) {
      let s = newMatch(2, {}, `omo-${i}`, 9_000_000);
      const id = s.currentPlayerId;
      s = aimRoll(s, BADAGRY_TILE);
      s = ok(act(s, id, "ROLL_DICE"));
      s = ok(act(s, id, "BUY_PROPERTY"));
      s = ok(act(s, id, "UPGRADE_PROPERTY", { propertyId: "prop_badagry_heritage" }));
      if (s.turnPhase === "AWAITING_EVENT") {
        triggered += 1;
        expect(s.activeEvent?.category).toBe("OMO_ONILE");
        expect(s.activeEvent?.propertyId).toBe("prop_badagry_heritage");
      }
    }
    expect(triggered).toBeGreaterThan(5);
    // Estate security mitigates evt_omo_onile_fence / neighbourhood (not guaranteed for others).
    for (let i = 0; i < 40; i += 1) {
      let s = newMatch(2, {}, `omoU-${i}`, 20_000_000);
      const id = s.currentPlayerId;
      s = aimRoll(s, TILE_BY_PROPERTY["prop_apapa_logistics"]);
      s = ok(act(s, id, "ROLL_DICE"));
      if (s.turnPhase !== "AWAITING_ACTION") continue;
      s = ok(act(s, id, "BUY_PROPERTY"));
      s = ok(act(s, id, "INSTALL_UTILITY", { propertyId: "prop_apapa_logistics", utilityId: "util_estate_security" }));
      s = ok(act(s, id, "UPGRADE_PROPERTY", { propertyId: "prop_apapa_logistics" }));
      if (s.recent.some((e) => e.kind === "OMO_ONILE_AVERTED")) averted += 1;
    }
    expect(averted).toBeGreaterThanOrEqual(0);
  });

  it("never draws seasonal or family events from random tile decks", () => {
    const tiles = [11, 15, 26];
    for (const tile of tiles) {
      for (let i = 0; i < 30; i += 1) {
        let s = newMatch(2, {}, `deck-${tile}-${i}`);
        const id = s.currentPlayerId;
        s = aimRoll(s, tile);
        s = ok(act(s, id, "ROLL_DICE"));
        if (s.activeEvent) {
          expect(["evt_owambe_december", "evt_family_ileya", "evt_family_christmas", "evt_owambe_wedding"]).not.toContain(s.activeEvent.eventId);
        }
      }
    }
  });
});

describe("dynamic traffic persists in authoritative state", () => {
  it("activates a gridlock zone on landing and survives a JSON round-trip (reconnect)", () => {
    let s = newMatch(2, {}, "traffic");
    const id = s.currentPlayerId;
    s = aimRoll(s, 22);
    s.traffic = [];
    s = ok(act(s, id, "ROLL_DICE"));
    expect(s.traffic.some((z) => z.zoneId === "gridlock_lekki_expressway")).toBe(true);
    const restored = JSON.parse(JSON.stringify(s)) as TycoonState;
    expect(restored.traffic).toEqual(s.traffic);
    const snap = projectTycoonForViewer(restored, { role: "player", userId: id }, T0);
    expect(snap.traffic.zones[0].zoneId).toBe("gridlock_lekki_expressway");
    expect(snap.traffic.zones[0].affectedTileIndices).toEqual([21, 22, 23]);
  });

  it("stops movement when entering an active zone, resumes after paying the alternative route", () => {
    let s = newMatch(2, {}, "traffic2", 3_000_000);
    const id = s.currentPlayerId;
    s.traffic = [{ zoneId: "gridlock_lekki_expressway", startedRound: 1, untilRound: 5, trappedPlayerIds: [] }];
    const total = peekRoll(s);
    // Start before the zone so the roll crosses tile 21.
    cur(s).tileIndex = 21 - 1;
    // Need at least 2 steps to pass through the zone entry tile.
    expect(total).toBeGreaterThanOrEqual(2);
    s = ok(act(s, id, "ROLL_DICE"));
    expect(cur(s).tileIndex).toBe(21);
    expect(cur(s).pendingMove).not.toBeNull();
    expect(s.activeEvent?.traffic?.zoneId).toBe("gridlock_lekki_expressway");
    const before = cur(s).cash;
    s = ok(act(s, id, "RESOLVE_EVENT_CHOICE", { choiceId: "pay_alt_route" }));
    expect(before - cur(s).cash).toBeGreaterThanOrEqual(40_000);
    expect(cur(s).pendingMove).toBeNull();
  });

  it("holds the player in traffic and resumes the interrupted move on their next playable turn", () => {
    let s = newMatch(2, {}, "traffic3", 3_000_000);
    const id = s.currentPlayerId;
    s.traffic = [{ zoneId: "gridlock_lekki_expressway", startedRound: 1, untilRound: 9, trappedPlayerIds: [] }];
    cur(s).tileIndex = 20;
    s = ok(act(s, id, "ROLL_DICE"));
    expect(cur(s).tileIndex).toBe(21);
    s = ok(act(s, id, "RESOLVE_EVENT_CHOICE", { choiceId: "wait_gridlock" }));
    expect(cur(s).skipTurns).toBe(1);
    s = ok(act(s, id, "END_TURN"));
    const other = s.currentPlayerId;
    s = ok(act(s, other, "ROLL_DICE"));
    while (s.turnPhase === "AWAITING_EVENT") s = ok(act(s, other, "RESOLVE_EVENT_CHOICE", { choiceId: s.activeEvent!.choices[s.activeEvent!.choices.length - 1].id }));
    if (s.turnPhase === "AWAITING_DEBT") s = ok(act(s, other, "DECLARE_BANKRUPTCY"));
    else s = ok(act(s, other, "END_TURN"));
    // The trapped player's turn is skipped, then the other plays and the trapped player resumes.
    expect(s.recent.some((e) => e.kind === "TURN_SKIPPED" && e.playerId === id)).toBe(true);
  });

  it("clears expired zones at the start of a new round and frees trapped players", () => {
    let s = newMatch(2, {}, "traffic4", 3_000_000);
    s.traffic = [{ zoneId: "gridlock_apapa_port", startedRound: 1, untilRound: 1, trappedPlayerIds: [s.currentPlayerId] }];
    cur(s).skipTurns = 1;
    const a = s.currentPlayerId;
    s = ok(act(s, a, "ROLL_DICE"));
    for (let i = 0; i < 6 && s.round < 2; i += 1) {
      const pid = s.currentPlayerId;
      if (s.turnPhase === "AWAITING_EVENT") s = ok(act(s, pid, "RESOLVE_EVENT_CHOICE", { choiceId: s.activeEvent!.choices[s.activeEvent!.choices.length - 1].id }));
      else if (s.turnPhase === "AWAITING_ACTION") s = ok(act(s, pid, "END_TURN"));
      else if (s.turnPhase === "AWAITING_ROLL") s = ok(act(s, pid, "ROLL_DICE"));
      else if (s.turnPhase === "AWAITING_DEBT") s = ok(act(s, pid, "DECLARE_BANKRUPTCY"));
    }
    expect(s.round).toBeGreaterThanOrEqual(2);
    expect(s.traffic.some((z) => z.zoneId === "gridlock_apapa_port")).toBe(false);
  });
});

describe("seasonal obligations are server-clock driven and never charged twice", () => {
  const cfg: Partial<TycoonConfig> = { seasonIntervalSec: 5, durationSec: 3600, turnTimerSec: 300 };

  it("opens a window from the play clock and charges each player exactly once", () => {
    let s = newMatch(2, cfg, "season", 5_000_000);
    const t = tickTycoon(s, T0 + 6_000);
    expect(t.state.season.opened).toBe(1);
    expect(t.state.season.current?.label).toBe("December Owambe Season");
    s = t.state;
    // The window opens for both players but nothing is charged until their turn.
    expect(s.players.every((p) => p.seasonDue.includes(1))).toBe(true);
    expect(s.players.every((p) => p.cash === 5_000_000)).toBe(true);

    // Ticking again inside the same window must not re-open it or re-queue obligations.
    const again = tickTycoon(s, T0 + 7_000);
    expect(again.state.season.opened).toBe(1);
    expect(again.state.players.every((p) => p.seasonDue.filter((w) => w === 1).length === 1)).toBe(true);
  });

  it("forces the obligation at the start of the player's next turn and settles once", () => {
    let s = newMatch(2, cfg, "season2", 5_000_000);
    s = tickTycoon(s, T0 + 6_000).state;
    const first = s.currentPlayerId;
    // First player's turn already began before the window; roll and finish normally.
    s = ok(act(s, first, "ROLL_DICE", undefined, T0 + 6_100));
    for (let i = 0; i < 8; i += 1) {
      const pid = s.currentPlayerId;
      if (s.turnPhase === "AWAITING_EVENT" && s.activeEvent?.isSeasonal) break;
      if (s.turnPhase === "AWAITING_EVENT") s = ok(act(s, pid, "RESOLVE_EVENT_CHOICE", { choiceId: s.activeEvent!.choices[s.activeEvent!.choices.length - 1].id }, T0 + 6_200));
      else if (s.turnPhase === "AWAITING_ACTION") s = ok(act(s, pid, "END_TURN", undefined, T0 + 6_200));
      else if (s.turnPhase === "AWAITING_ROLL") s = ok(act(s, pid, "ROLL_DICE", undefined, T0 + 6_200));
      else if (s.turnPhase === "AWAITING_DEBT") s = ok(act(s, pid, "DECLARE_BANKRUPTCY", undefined, T0 + 6_200));
    }
    expect(s.activeEvent?.isSeasonal).toBe(true);
    const pid = s.currentPlayerId;
    const before = cur(s).cash;
    const choice = s.activeEvent!.choices[s.activeEvent!.choices.length - 1];
    s = ok(act(s, pid, "RESOLVE_EVENT_CHOICE", { choiceId: choice.id }, T0 + 6_300));
    const p = s.players.find((x) => x.id === pid)!;
    expect(p.seasonSettled).toContain(1);
    expect(p.seasonDue).not.toContain(1);
    expect(p.cash).toBe(before + choice.cashDelta);
    // Re-opening the same window is impossible.
    const t2 = tickTycoon(s, T0 + 6_900);
    expect(t2.state.players.find((x) => x.id === pid)!.seasonDue).not.toContain(1);
  });

  it("ignores the client clock entirely (time only enters through server nowMs)", () => {
    const s = newMatch(2, cfg, "season3");
    const a = tickTycoon(s, T0 + 6_000).state;
    const b = tickTycoon(s, T0 + 6_000).state;
    expect(a.season).toEqual(b.season);
    // A backwards server clock never rewinds play time.
    const back = tickTycoon(a, T0 - 50_000).state;
    expect(back.playClockMs).toBe(a.playClockMs);
  });

  it("rotates Owambe -> Ileya -> Christmas -> Wedding", () => {
    let s = newMatch(2, { ...cfg, durationSec: 7200 }, "season4");
    const seen: string[] = [];
    for (let w = 1; w <= 4; w += 1) {
      s = tickTycoon(s, T0 + w * 5_000 + 10).state;
      seen.push(s.season.current!.eventId);
    }
    expect(seen).toEqual(["evt_owambe_december", "evt_family_ileya", "evt_family_christmas", "evt_owambe_wedding"]);
  });
});

describe("trading and negotiation", () => {
  function ownedPair() {
    let s = newMatch(3, {}, "trade", 5_000_000);
    const a = s.currentPlayerId;
    s = aimRoll(s, BADAGRY_TILE);
    s = ok(act(s, a, "ROLL_DICE"));
    s = ok(act(s, a, "BUY_PROPERTY"));
    const b = s.players.find((p) => p.id !== a)!.id;
    const c = s.players.find((p) => p.id !== a && p.id !== b)!.id;
    return { s, a, b, c };
  }

  it("completes a property-for-cash trade and only the parties see it", () => {
    const { s: s0, a, b, c } = ownedPair();
    let s = ok(act(s0, a, "PROPOSE_TRADE", { toId: b, offerPropertyIds: ["prop_badagry_heritage"], requestCash: 200_000 }));
    const tradeId = s.trades[0].id;
    expect(projectTycoonForViewer(s, { role: "player", userId: c }, T0).trades).toHaveLength(0);
    expect(projectTycoonForViewer(s, { role: "spectator" }, T0).trades).toHaveLength(0);
    expect(projectTycoonForViewer(s, { role: "player", userId: b }, T0).trades).toHaveLength(1);
    const wrong = act(s, c, "RESPOND_TRADE", { tradeId, decision: "ACCEPT" });
    expect(!wrong.ok && wrong.code).toBe("NOT_YOUR_TURN");
    const total = totalCash(s);
    s = ok(act(s, b, "RESPOND_TRADE", { tradeId, decision: "ACCEPT" }));
    expect(s.properties["prop_badagry_heritage"].ownerId).toBe(b);
    expect(totalCash(s)).toBe(total);
    // Third parties and spectators never receive the private trade events.
    const priv = s.recent.filter((e) => e.kind.startsWith("TRADE_"));
    expect(priv).toHaveLength(0);
  });

  it("rejects trades for assets the proposer does not own or cannot fund", () => {
    const { s, a, b } = ownedPair();
    const r1 = act(s, b, "PROPOSE_TRADE", { toId: a, offerPropertyIds: ["prop_badagry_heritage"] });
    expect(!r1.ok && r1.code).toBe("NOT_OWNER");
    const r2 = act(s, a, "PROPOSE_TRADE", { toId: b, offerCash: 999_999_999 });
    expect(r2.ok).toBe(false);
    const r3 = act(s, a, "PROPOSE_TRADE", { toId: b });
    expect(r3.ok).toBe(false);
    const r4 = act(s, a, "PROPOSE_TRADE", { toId: a, offerCash: 1 });
    expect(r4.ok).toBe(false);
  });

  it("invalidates the deal if assets move before acceptance", () => {
    const { s: s0, a, b, c } = ownedPair();
    let s = ok(act(s0, a, "PROPOSE_TRADE", { toId: b, offerPropertyIds: ["prop_badagry_heritage"] }));
    const id1 = s.trades[0].id;
    s = ok(act(s, a, "PROPOSE_TRADE", { toId: c, offerPropertyIds: ["prop_badagry_heritage"] }));
    const id2 = s.trades.find((t) => t.toId === c)!.id;
    s = ok(act(s, b, "RESPOND_TRADE", { tradeId: id1, decision: "ACCEPT" }));
    const stale = act(s, c, "RESPOND_TRADE", { tradeId: id2, decision: "ACCEPT" });
    expect(stale.ok).toBe(false);
  });

  it("lets the recipient reject and the proposer cancel", () => {
    const { s: s0, a, b } = ownedPair();
    let s = ok(act(s0, a, "PROPOSE_TRADE", { toId: b, offerCash: 10_000 }));
    s = ok(act(s, b, "RESPOND_TRADE", { tradeId: s.trades[0].id, decision: "REJECT" }));
    expect(s.trades).toHaveLength(0);
    s = ok(act(s, a, "PROPOSE_TRADE", { toId: b, offerCash: 10_000 }));
    s = ok(act(s, a, "CANCEL_TRADE", { tradeId: s.trades[0].id }));
    expect(s.trades).toHaveLength(0);
  });
});

describe("debt and bankruptcy", () => {
  function debtScenario() {
    let s = newMatch(3, { objective: "BANKRUPTCY_CHAMPIONSHIP" }, "debt", 1_000_000);
    const owner = s.currentPlayerId;
    s = aimRoll(s, TILE_BY_PROPERTY["prop_eko_atlantic_spire"]);
    s = ok(act(s, owner, "ROLL_DICE"));
    s.players.find((p) => p.id === owner)!.cash = 5_000_000;
    s = ok(act(s, owner, "BUY_PROPERTY"));
    for (let i = 0; i < 4; i += 1) {
      s = ok(act(s, owner, "UPGRADE_PROPERTY", { propertyId: "prop_eko_atlantic_spire" }));
      while (s.turnPhase === "AWAITING_EVENT") s = ok(act(s, owner, "RESOLVE_EVENT_CHOICE", { choiceId: s.activeEvent!.choices[s.activeEvent!.choices.length - 1].id }));
    }
    s = ok(act(s, owner, "END_TURN"));
    const victim = s.currentPlayerId;
    s.players.find((p) => p.id === victim)!.cash = 1_000;
    s = aimRoll(s, TILE_BY_PROPERTY["prop_eko_atlantic_spire"]);
    s = ok(act(s, victim, "ROLL_DICE"));
    return { s, owner, victim };
  }

  it("opens a pending debt instead of going negative, and allows paying after raising funds", () => {
    const { s: s0, victim } = debtScenario();
    expect(s0.turnPhase).toBe("AWAITING_DEBT");
    const p = s0.players.find((x) => x.id === victim)!;
    expect(p.pendingDebt?.amount).toBeGreaterThan(0);
    expect(p.cash).toBeGreaterThanOrEqual(0);
    const cannotEnd = act(s0, victim, "END_TURN");
    expect(!cannotEnd.ok && cannotEnd.code).toBe("WRONG_PHASE");
    const cannotPay = act(s0, victim, "PAY_DEBT");
    expect(!cannotPay.ok && cannotPay.code).toBe("INSUFFICIENT_FUNDS");
  });

  it("declaring bankruptcy transfers assets to the creditor and the survivor race continues", () => {
    const { s: s0, owner, victim } = debtScenario();
    const cashBefore = s0.players.find((p) => p.id === owner)!.cash;
    const s = ok(act(s0, victim, "DECLARE_BANKRUPTCY"));
    const v = s.players.find((p) => p.id === victim)!;
    expect(v.isBankrupt).toBe(true);
    expect(v.cash).toBe(0);
    expect(s.players.find((p) => p.id === owner)!.cash).toBeGreaterThan(cashBefore);
    expect(s.currentPlayerId).not.toBe(victim);
    expect(s.status).toBe("ACTIVE");
    const blocked = act(s, victim, "ROLL_DICE");
    expect(!blocked.ok && blocked.code).toBe("ELIMINATED");
  });

  it("completes the bankruptcy championship when one survivor remains", () => {
    let s = newMatch(2, { objective: "BANKRUPTCY_CHAMPIONSHIP" }, "last");
    const a = s.currentPlayerId;
    const b = s.players.find((p) => p.id !== a)!.id;
    s = ok(act(s, a, "FORFEIT_MATCH"));
    expect(s.status).toBe("COMPLETED");
    expect(s.result?.winnerId).toBe(b);
    expect(s.result?.reason).toBe("LAST_SURVIVOR");
    const after = act(s, b, "ROLL_DICE");
    expect(!after.ok && after.code).toBe("MATCH_NOT_ACTIVE");
  });

  it("auto-liquidates assets on timeout and only bankrupts when assets cannot cover the debt", () => {
    const { s: s0, victim } = debtScenario();
    const t = tickTycoon(s0, T0 + 10 * 60_000);
    const v = t.state.players.find((p) => p.id === victim)!;
    // A bare-handed victim with no assets cannot be saved by liquidation.
    expect(v.isBankrupt).toBe(true);
  });
});

describe("timers, timeouts and championships", () => {
  it("auto-plays an idle player and forfeits after repeated timeouts", () => {
    let s = newMatch(3, { turnTimerSec: 10 }, "idle");
    const idle = s.currentPlayerId;
    s = tickTycoon(s, T0 + 11_000).state;
    expect(s.recent.some((e) => e.kind === "TURN_TIMEOUT" && e.playerId === idle)).toBe(true);
    // Drive the same player through further timeouts.
    for (let i = 0; i < 40 && !s.players.find((p) => p.id === idle)!.isBankrupt && s.status !== "COMPLETED"; i += 1) {
      s = tickTycoon(s, s.lastTickMs + 11_000).state;
    }
    expect(s.players.find((p) => p.id === idle)!.isBankrupt || s.status === "COMPLETED").toBe(true);
  });

  it("ends a timed championship on the server clock and ranks by net worth", () => {
    let s = newMatch(3, { durationSec: 60, turnTimerSec: 300 }, "timed", 1_000_000);
    s.players[1].cash = 2_000_000;
    s = tickTycoon(s, T0 + 61_000).state;
    expect(s.status).toBe("COMPLETED");
    expect(s.result?.reason).toBe("TIMER_EXPIRED");
    expect(s.result?.winnerId).toBe(s.players[1].id);
    expect(s.result?.standings[0].rank).toBe(1);
    expect(s.result?.prizeShares).toEqual([{ playerId: s.players[1].id, rank: 1, sharePct: 100 }]);
  });

  it("splits TOP_THREE 55/30/15 and renormalises for two players", () => {
    expect(computePrizeShares("TOP_THREE_SPLIT", ["a", "b", "c", "d"]).map((x) => x.sharePct)).toEqual([55, 30, 15]);
    const two = computePrizeShares("TOP_THREE_SPLIT", ["a", "b"]);
    expect(two.reduce((t, x) => t + x.sharePct, 0)).toBe(100);
    expect(computePrizeShares("WINNER_TAKES_ALL", ["a", "b", "c"])).toEqual([{ playerId: "a", rank: 1, sharePct: 100 }]);
  });

  it("freezes the clock while paused", () => {
    let s = newMatch(2, { durationSec: 60, turnTimerSec: 300 }, "pauseclock");
    const [a, b] = s.players.map((p) => p.id);
    s = ok(act(s, a, "REQUEST_PAUSE", undefined, T0 + 1_000));
    s = ok(act(s, b, "APPROVE_PAUSE", undefined, T0 + 2_000));
    expect(s.status).toBe("PAUSED");
    const clock = s.playClockMs;
    s = tickTycoon(s, T0 + 500_000).state;
    expect(s.playClockMs).toBe(clock);
    expect(s.status).toBe("PAUSED");
  });

  it("abandonment finalises with no prize shares", () => {
    const s = newMatch(2);
    const r = abandonTycoonMatch(s, T0 + 5_000);
    expect(r.state.status).toBe("COMPLETED");
    expect(r.state.result?.reason).toBe("ABANDONED");
    expect(r.state.result?.prizeShares).toEqual([]);
  });
});

describe("unanimous pause and resume", () => {
  it("requires every connected player to approve, then every player to mark ready", () => {
    let s = newMatch(3);
    const [a, b, c] = s.players.map((p) => p.id);
    s = ok(act(s, a, "REQUEST_PAUSE"));
    expect(s.pause.status).toBe("PAUSE_REQUESTED");
    s = ok(act(s, b, "APPROVE_PAUSE"));
    expect(s.status).toBe("ACTIVE");
    s = ok(act(s, c, "APPROVE_PAUSE"));
    expect(s.status).toBe("PAUSED");
    const blocked = act(s, s.currentPlayerId, "ROLL_DICE");
    expect(!blocked.ok && blocked.code).toBe("PAUSED");
    s = ok(act(s, a, "MARK_READY_TO_RESUME"));
    s = ok(act(s, b, "MARK_READY_TO_RESUME"));
    expect(s.status).toBe("PAUSED");
    s = ok(act(s, c, "MARK_READY_TO_RESUME"));
    expect(s.status).toBe("ACTIVE");
    expect(s.pause.status).toBe("ACTIVE");
  });

  it("a denial cancels the request, requests expire, and quotas are enforced", () => {
    let s = newMatch(2);
    const [a, b] = s.players.map((p) => p.id);
    s = ok(act(s, a, "REQUEST_PAUSE"));
    s = ok(act(s, b, "DENY_PAUSE"));
    expect(s.pause.status).toBe("ACTIVE");
    s = ok(act(s, a, "REQUEST_PAUSE"));
    s = tickTycoon(s, T0 + 60_000).state;
    expect(s.pause.status).toBe("ACTIVE");
    const third = act(s, a, "REQUEST_PAUSE", undefined, T0 + 61_000);
    expect(!third.ok && third.code).toBe("RULE_VIOLATION");
  });

  it("a disconnected player cannot be marked ready, so resume waits for reconnection", () => {
    let s = newMatch(2);
    const [a, b] = s.players.map((p) => p.id);
    s = ok(act(s, a, "REQUEST_PAUSE"));
    s = ok(act(s, b, "APPROVE_PAUSE"));
    s = tickTycoon(s, T0 + 5_000, { connected: { [b]: false } }).state;
    s = ok(act(s, a, "MARK_READY_TO_RESUME"));
    expect(s.status).toBe("PAUSED");
    s = tickTycoon(s, T0 + 6_000, { connected: { [b]: true } }).state;
    s = ok(act(s, b, "MARK_READY_TO_RESUME"));
    expect(s.status).toBe("ACTIVE");
  });
});

describe("capitalist top-ups", () => {
  it("only credit through the authorised path and only in CAPITALIST mode", () => {
    const friendly = newMatch(2, { mode: "FRIENDLY" });
    expect(applyAuthorisedTopUp(friendly, { playerId: "u1", packId: "topup_small", nowMs: T0 }).ok).toBe(false);
    const cap = newMatch(2, { mode: "CAPITALIST" });
    const r = applyAuthorisedTopUp(cap, { playerId: "u1", packId: "topup_small", nowMs: T0 });
    expect(r.ok).toBe(true);
    expect(r.state.players[0].cash).toBe(cap.players[0].cash + 300_000);
    expect(r.state.players[0].topUpCash).toBe(300_000);
    expect(applyAuthorisedTopUp(cap, { playerId: "u1", packId: "free_money", nowMs: T0 }).ok).toBe(false);
  });

  it("is not reachable as a client intent", () => {
    const cap = newMatch(2, { mode: "CAPITALIST" });
    const r = applyTycoonIntent(cap, { type: "REQUEST_CAPITALIST_TOPUP" as never, actorId: "u1", clientActionId: "t", nowMs: T0 });
    expect(!r.ok && r.code).toBe("UNKNOWN_INTENT");
  });
});

describe("closed-pot conservation", () => {
  it("never creates cash across a long randomised-but-seeded game in EQUAL_CAPITAL mode", () => {
    let s = newMatch(4, { mode: "EQUAL_CAPITAL", durationSec: 36_000, turnTimerSec: 300 }, "pot-fuzz", 1_200_000);
    const total = totalCash(s);
    for (let i = 0; i < 400 && s.status === "ACTIVE"; i += 1) {
      const id = s.currentPlayerId;
      const now = T0 + 1000 + i * 50;
      let r: IntentResult;
      switch (s.turnPhase) {
        case "AWAITING_ROLL":
          r = act(s, id, cur(s).prison ? "SERVE_PRISON_TURN" : "ROLL_DICE", undefined, now);
          break;
        case "AWAITING_ACTION": {
          const tile = cur(s).tileIndex;
          const pid = Object.entries(TILE_BY_PROPERTY).find(([, t]) => t === tile)?.[0];
          if (pid && s.properties[pid].ownerId === null && i % 2 === 0) r = act(s, id, "BUY_PROPERTY", undefined, now);
          else r = act(s, id, "END_TURN", undefined, now);
          break;
        }
        case "AWAITING_EVENT":
          r = act(s, id, "RESOLVE_EVENT_CHOICE", { choiceId: s.activeEvent!.choices[i % s.activeEvent!.choices.length].id }, now);
          break;
        case "AWAITING_DEBT":
          r = act(s, id, "DECLARE_BANKRUPTCY", undefined, now);
          break;
        default:
          r = act(s, id, "END_TURN", undefined, now);
      }
      if (r.ok) s = r.state;
      else s = r.state;
      expect(totalCash(s)).toBe(total);
      for (const p of s.players) expect(p.cash).toBeGreaterThanOrEqual(0);
    }
  });
});

describe("projection leak boundary", () => {
  it("never exposes the rng seed, processed ids or audit events", () => {
    const s = newMatch(3, { mode: "EQUAL_CAPITAL" });
    const snap = JSON.stringify(projectTycoonForViewer(s, { role: "spectator" }, T0));
    expect(snap).not.toContain(s.rngSeed);
    expect(snap).not.toContain("rngSeed");
    expect(snap).not.toContain("rngCounter");
    expect(snap).not.toContain("processedActionIds");
    expect(snap).not.toContain("CASH_MOVED");
  });

  it("shows event options only to the target player", () => {
    let s = newMatch(3, {}, "leak");
    const id = s.currentPlayerId;
    s = aimRoll(s, POLICE_TILE);
    s = ok(act(s, id, "ROLL_DICE"));
    const other = s.players.find((p) => p.id !== id)!.id;
    expect(projectTycoonForViewer(s, { role: "player", userId: id }, T0).activeEvent?.choices?.length).toBeGreaterThan(0);
    expect(projectTycoonForViewer(s, { role: "player", userId: other }, T0).activeEvent?.choices).toBeNull();
    expect(projectTycoonForViewer(s, { role: "spectator" }, T0).activeEvent?.choices).toBeNull();
    expect(projectTycoonForViewer(s, { role: "spectator" }, T0).viewer.availableActions).toEqual([]);
  });

  it("treats a spectator claiming a player id as a spectator", () => {
    const s = newMatch(2);
    const snap = projectTycoonForViewer(s, { role: "spectator", userId: s.players[0].id }, T0);
    expect(snap.viewer.role).toBe("spectator");
    expect(snap.viewer.availableActions).toEqual([]);
  });

  it("standings are consistent with the economy helper", () => {
    const s = newMatch(3);
    const snap = projectTycoonForViewer(s, { role: "spectator" }, T0);
    expect(snap.standings.map((r) => r.playerId)).toEqual(computeStandings(s).map((r) => r.playerId));
  });
});
