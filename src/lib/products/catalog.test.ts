import { describe, expect, it } from "vitest";
import {
  TRC_GAMES_CATALOG,
  TRC_PRIMARY_DESTINATIONS,
  TRC_QUIZ_EXPERIENCES,
} from "@/lib/products/catalog";
import { findForbiddenProductTerms } from "@/lib/product-terminology";

describe("TRC product-first catalog integrity", () => {
  it("defines all 10 required customer-facing product destinations", () => {
    expect(TRC_PRIMARY_DESTINATIONS.map((d) => d.label)).toEqual([
      "Games",
      "Quiz",
      "Connections",
      "Platform Host",
      "Buy & Sell Coin",
      "Raffle",
      "Ajo / Isusu",
      "Shop",
      "Advertise",
      "Community",
    ]);
  });

  it("lists the nine non-quiz games and keeps quiz games in the Quiz catalogue", () => {
    const ids = TRC_GAMES_CATALOG.map((g) => g.id);
    expect(ids).toEqual([
      "ludo",
      "property-tycoon",
      "whot",
      "scrabble",
      "checkers",
      "penalty-clash",
      "boxing",
      "danfo",
      "japa",
    ]);

    expect(TRC_QUIZ_EXPERIENCES.map((experience) => experience.id)).toEqual([
      "practice-studio",
      "live-companion",
      "trc-quiz-arena",
      "chase",
      "quiz-arena",
      "drop-zone",
    ]);
    expect(TRC_QUIZ_EXPERIENCES.find((experience) => experience.id === "drop-zone")?.href)
      .toBe("/quizzes/drop-zone");
    expect(TRC_QUIZ_EXPERIENCES.find((experience) => experience.id === "trc-quiz-arena")?.href)
      .toBe("/quizzes/trc-quiz-arena");

    const serialized = JSON.stringify({
      TRC_PRIMARY_DESTINATIONS,
      TRC_GAMES_CATALOG,
      TRC_QUIZ_EXPERIENCES,
    });
    expect(serialized.toLowerCase()).not.toContain("jackpot");
    expect(findForbiddenProductTerms(serialized)).toEqual([]);
  });

  it("preserves JAPA 18+ age gate and desktop keyboard restrictions truthfully", () => {
    const japa = TRC_GAMES_CATALOG.find((g) => g.id === "japa");
    expect(japa).toBeDefined();
    expect(japa?.href).toBe("/japa");
    expect(japa?.adultOnly18Plus).toBe(true);
    expect(japa?.desktopKeyboardOnly).toBe(true);
    expect(japa?.requiresSignIn).toBe(true);
    expect(japa?.guestPlayable).toBe(false);
    expect(japa?.platformNotes.join(" ")).toMatch(/touch controls not available yet/i);
  });
});
