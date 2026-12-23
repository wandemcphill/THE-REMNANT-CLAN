import { describe, expect, it } from "vitest";
import { validateRecordMatchInput } from "./validation";

const validDecision = {
  fighterId: "fighter-1",
  opponentName: "Musa Anvil",
  opponentStyle: "slugger",
  opponentRating: 72,
  mode: "cpu_bout",
  competitionFormat: "amateur",
  outcome: "win",
  method: "UD",
  endedRound: 1,
  endedTimeSec: 60,
  roundsScheduled: 3,
  knockdownsScored: 0,
  knockdownsSuffered: 0,
  judgeScores: ["10-9", "10-9", "9-10"],
  rounds: [
    {
      roundNumber: 1,
      fighterPoints: 10,
      opponentPoints: 9,
      fighterThrown: 15,
      fighterLanded: 8,
      opponentThrown: 12,
      opponentLanded: 5,
      fighterKnockdowns: 0,
      opponentKnockdowns: 0,
    },
  ],
};

describe("boxing match submission evidence validation", () => {
  it("accepts a complete decision result with a matching judge majority", () => {
    const parsed = validateRecordMatchInput(validDecision);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) throw new Error(parsed.error);
    expect(parsed.data.rounds).toHaveLength(1);
    expect(parsed.data.judgeScores).toEqual(["10-9", "10-9", "9-10"]);
  });

  it("rejects a result that omits every round record", () => {
    const parsed = validateRecordMatchInput({ ...validDecision, rounds: [] });
    expect(parsed).toMatchObject({
      ok: false,
      error: "A completed match must include exactly one valid round record for every round played.",
    });
  });

  it("rejects a decision outcome that contradicts the judge majority", () => {
    const parsed = validateRecordMatchInput({
      ...validDecision,
      judgeScores: ["9-10", "9-10", "10-9"],
    });
    expect(parsed).toMatchObject({ ok: false });
  });

  it("rejects knockout claims without a recorded knockdown", () => {
    const parsed = validateRecordMatchInput({
      ...validDecision,
      method: "KO",
      knockdownsScored: 0,
    });
    expect(parsed).toMatchObject({ ok: false });
  });

  it("accepts a knockout loss when the round records the knockdown suffered", () => {
    const parsed = validateRecordMatchInput({
      ...validDecision,
      outcome: "loss",
      method: "KO",
      knockdownsSuffered: 1,
      judgeScores: ["9-10", "9-10", "9-10"],
      rounds: [
        {
          ...validDecision.rounds[0],
          fighterPoints: 9,
          opponentPoints: 10,
          opponentKnockdowns: 1,
        },
      ],
    });
    expect(parsed.ok).toBe(true);
  });

  it("rejects match-level knockdown totals that disagree with round records", () => {
    const parsed = validateRecordMatchInput({
      ...validDecision,
      knockdownsScored: 1,
    });
    expect(parsed).toMatchObject({ ok: false });
  });

  it("requires all three judge scorecards", () => {
    const parsed = validateRecordMatchInput({
      ...validDecision,
      judgeScores: ["10-9"],
    });
    expect(parsed).toMatchObject({ ok: false });
  });

  it("rejects incomplete round sequences", () => {
    const parsed = validateRecordMatchInput({
      ...validDecision,
      endedRound: 2,
    });
    expect(parsed).toMatchObject({ ok: false });
  });
});
