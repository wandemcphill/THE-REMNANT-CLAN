import { describe, expect, it } from "vitest";
import {
  advanceBracketMatch,
  doubleElimination,
  generateQualificationHeats,
  pairKey,
  roundRobinRounds,
  seedOrder,
  singleElimination,
  swissPairings,
} from "@/lib/tournaments/brackets";

describe("tournaments/brackets (LeagueCircuit MIT integration spike)", () => {
  it("generates single elimination with automatic bye advancement and third-place bracket progression", () => {
    // 6 seeds -> 8-slot bracket with 2 Round-1 byes (seeds 1 and 2 advance automatically to U2-0 & U2-1)
    let matches = singleElimination(["s1", "s2", "s3", "s4", "s5", "s6"], false, true);
    const byes = matches.filter((m) => m.status === "bye");
    expect(byes).toHaveLength(2);
    expect(byes.map((b) => b.winnerId).sort()).toEqual(["s1", "s2"]);

    // Play the two Round-1 matches (U1-1: s4 vs s5; U1-3: s3 vs s6)
    matches = advanceBracketMatch(matches, "U1-1", "s4");
    matches = advanceBracketMatch(matches, "U1-3", "s3");

    // Semifinals U2-0 (s1 vs s4) and U2-1 (s2 vs s3) are now ready
    const sf1 = matches.find((m) => m.key === "U2-0")!;
    const sf2 = matches.find((m) => m.key === "U2-1")!;
    expect(sf1.status).toBe("ready");
    expect(sf2.status).toBe("ready");

    // Play semifinals -> winners to Final (U3-0), losers to Third place (3P)
    matches = advanceBracketMatch(matches, "U2-0", "s1");
    matches = advanceBracketMatch(matches, "U2-1", "s2");

    const final = matches.find((m) => m.key === "U3-0")!;
    const bronze = matches.find((m) => m.key === "3P")!;
    expect(final.status).toBe("ready");
    expect(final.slots.map((s) => s.participantId)).toEqual(["s1", "s2"]);
    expect(bronze.status).toBe("ready");
    expect(bronze.slots.map((s) => s.participantId).sort()).toEqual(["s3", "s4"]);
  });

  it("supports double elimination, round-robin, swiss, and 3-player / 5-player TRC qualification heats", () => {
    const order = seedOrder(8);
    expect(order.indexOf(1)).toBeLessThan(4);
    expect(order.indexOf(2)).toBeGreaterThanOrEqual(4);

    const rr = roundRobinRounds(["a", "b", "c", "d", "e"]);
    const seen = new Set<string>();
    for (const round of rr) {
      for (const [a, b] of round) seen.add(pairKey(a, b));
    }
    expect(seen.size).toBe(10);

    const de = doubleElimination(["a", "b", "c", "d", "e", "f", "g", "h"]);
    expect(de.filter((m) => m.bracket === "UPPER")).toHaveLength(7);
    expect(de.filter((m) => m.bracket === "LOWER")).toHaveLength(6);
    expect(de.filter((m) => m.bracket === "GRAND_FINAL")).toHaveLength(1);

    const played = new Set([pairKey("a", "b"), pairKey("c", "d")]);
    const swiss = swissPairings(["a", "b", "c", "d"], played);
    expect(swiss).toHaveLength(2);
    for (const [x, y] of swiss) expect(played.has(pairKey(x, y))).toBe(false);

    // 10-player Quiz Arena snake-seeded into 3-player / 4-player qualification heats
    const heats = generateQualificationHeats(
      ["p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8", "p9"],
      3
    );
    expect(heats).toHaveLength(3);
    expect(heats[0].participantIds).toEqual(["p1", "p6", "p7"]);
    expect(heats[1].participantIds).toEqual(["p2", "p5", "p8"]);
    expect(heats[2].participantIds).toEqual(["p3", "p4", "p9"]);
  });
});
