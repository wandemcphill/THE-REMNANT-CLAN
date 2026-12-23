import { describe, expect, it } from "vitest";
import { parseAuthoritativeInputCommand } from "./combat-authority";

describe("authoritative boxing command parser", () => {
  it("accepts supported strike and dodge commands", () => {
    expect(parseAuthoritativeInputCommand({ type: "strike", strikeKind: "cross" })).toEqual({
      type: "strike",
      strikeKind: "cross",
    });
    expect(parseAuthoritativeInputCommand({ type: "dodge", dodgeKind: "shoulder_roll" })).toEqual({
      type: "dodge",
      dodgeKind: "shoulder_roll",
    });
  });

  it("accepts bounded movement and bout-clock commands", () => {
    expect(parseAuthoritativeInputCommand({ type: "move", dx: 1, dz: -1, guard: true })).toEqual({
      type: "move",
      dx: 1,
      dz: -1,
      guard: true,
    });
    expect(parseAuthoritativeInputCommand({ type: "advance_clock", dtSec: 5 })).toEqual({
      type: "advance_clock",
      dtSec: 5,
    });
  });

  it("rejects unknown strike and dodge variants", () => {
    expect(parseAuthoritativeInputCommand({ type: "strike", strikeKind: "instant_ko" })).toBeNull();
    expect(parseAuthoritativeInputCommand({ type: "dodge", dodgeKind: "teleport" })).toBeNull();
  });

  it("rejects NaN, infinity and out-of-range movement values", () => {
    expect(parseAuthoritativeInputCommand({ type: "move", dx: Number.NaN, dz: 0, guard: false })).toBeNull();
    expect(parseAuthoritativeInputCommand({ type: "move", dx: Number.POSITIVE_INFINITY, dz: 0, guard: false })).toBeNull();
    expect(parseAuthoritativeInputCommand({ type: "move", dx: 1.01, dz: 0, guard: false })).toBeNull();
    expect(parseAuthoritativeInputCommand({ type: "move", dx: 0, dz: 0, guard: "yes" })).toBeNull();
  });

  it("rejects non-finite or oversized clock advances", () => {
    expect(parseAuthoritativeInputCommand({ type: "advance_clock", dtSec: Number.NaN })).toBeNull();
    expect(parseAuthoritativeInputCommand({ type: "advance_clock", dtSec: Number.POSITIVE_INFINITY })).toBeNull();
    expect(parseAuthoritativeInputCommand({ type: "advance_clock", dtSec: 5.01 })).toBeNull();
    expect(parseAuthoritativeInputCommand({ type: "advance_clock", dtSec: 0 })).toBeNull();
  });

  it("rejects nulls, arrays and unknown command types", () => {
    expect(parseAuthoritativeInputCommand(null)).toBeNull();
    expect(parseAuthoritativeInputCommand([])).toBeNull();
    expect(parseAuthoritativeInputCommand({ type: "admin_win" })).toBeNull();
  });
});
