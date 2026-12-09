import { describe, expect, it } from "vitest";
import { giveawayDrawMessage, giveawayEnterMessage } from "@/lib/giveaways/result";

describe("giveaway result messages", () => {
  it("awards the entry message once and says so on a replay", () => {
    expect(giveawayEnterMessage({ replayed: false })).toBe(
      "Entry locked in. +10 loyalty points awarded."
    );
    expect(giveawayEnterMessage({ replayed: true })).toBe(
      "You are already entered in this giveaway."
    );
    expect(giveawayEnterMessage({ replayed: true })).not.toMatch(/\+10/);
  });

  it("does not describe a repeated draw as a new prize run", () => {
    expect(giveawayDrawMessage({ winners_selected: 2, replayed: false })).toBe(
      "The draw is finished. 2 people won."
    );
    expect(giveawayDrawMessage({ winners_selected: 1, replayed: true })).toBe(
      "This draw was already finished. 1 person won."
    );
  });
});
