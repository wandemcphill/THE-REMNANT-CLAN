import { describe, expect, it } from "vitest";
import { dropZoneEventDetail } from "./view";

describe("dropZoneEventDetail", () => {
  it("writes the collected coin values for a landed drop", () => {
    expect(
      dropZoneEventDetail({
        gameType: "drop_zone",
        type: "drop.token_landed",
        payload: {
          pointsEarned: 41,
          collectedCoins: [{ pointValue: 1 }, { pointValue: 5 }, { pointValue: 10 }, { pointValue: 25 }],
        },
      }),
    ).toBe("1 + 5 + 10 + 25 = 41");
  });

  it("says when the pit stayed empty", () => {
    expect(
      dropZoneEventDetail({
        gameType: "drop_zone",
        type: "drop.token_landed",
        payload: { pointsEarned: 0, collectedCoins: [] },
      }),
    ).toBe("No coins fell");
  });

  it("leaves other games and score lines unlabeled", () => {
    expect(
      dropZoneEventDetail({
        gameType: "roll_and_drop",
        type: "drop.token_landed",
        payload: { pointsEarned: 5, collectedCoins: [{ pointValue: 5 }] },
      }),
    ).toBeNull();
    expect(
      dropZoneEventDetail({
        gameType: "drop_zone",
        type: "score.updated",
        payload: { pointsEarned: 5 },
      }),
    ).toBeNull();
  });
});
