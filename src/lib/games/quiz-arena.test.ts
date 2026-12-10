import { describe, expect, it } from "vitest";
import { NAIJA_QUIZ_COLLECTION_ID, type QuestionRecord } from "@/lib/arena/question-bank";
import {
  advanceQuizArenaQuestion,
  createQuizArenaMatch,
  projectQuizArenaForViewer,
  revealQuizArenaRound,
  submitQuizArenaAnswer,
} from "./quiz-arena";

const BANK: QuestionRecord[] = [
  {
    id: "nq-1",
    questionFamilyId: "fam-lagos-capital",
    prompt: "Which Nigerian city served as federal capital until December 1991?",
    options: ["Ibadan", "Lagos", "Kaduna", "Calabar"],
    correctIndex: 1,
    explanation: "Abuja officially became Nigeria's capital on 12 December 1991.",
    category: "history",
    subcategory: "nigerian_history",
    difficulty: "easy",
    source: "TRC Editorial",
    provenance: "Verified",
    reviewStatus: "approved",
    language: "en",
    collections: [NAIJA_QUIZ_COLLECTION_ID],
  },
  {
    id: "nq-2",
    questionFamilyId: "fam-afrobeats-fela",
    prompt: "Who pioneered the Afrobeat musical genre in Nigeria?",
    options: ["Fela Kuti", "King Sunny Ade", "Ebenezer Obey", "Majek Fashek"],
    correctIndex: 0,
    explanation: "Fela Anikulapo Kuti coined and popularized Afrobeat.",
    category: "music",
    subcategory: "afrobeats",
    difficulty: "easy",
    source: "TRC Editorial",
    provenance: "Verified",
    reviewStatus: "approved",
    language: "en",
    collections: [NAIJA_QUIZ_COLLECTION_ID],
  },
  {
    id: "nq-3",
    questionFamilyId: "fam-nollywood",
    prompt: "Which 1992 home-video film is widely credited with launching modern Nollywood?",
    options: ["Living in Bondage", "Rattlesnake", "Glamour Girls", "Igodo"],
    correctIndex: 0,
    explanation: "Living in Bondage catalyzed Nigeria's modern video film industry.",
    category: "nollywood",
    subcategory: "cinema",
    difficulty: "medium",
    source: "TRC Editorial",
    provenance: "Verified",
    reviewStatus: "approved",
    language: "en",
    collections: [NAIJA_QUIZ_COLLECTION_ID],
  },
];

describe("Quiz Arena server-authoritative engine", () => {
  it("prevents contestant answer leakage until all active players submit and excludes seen families", () => {
    const start = createQuizArenaMatch({
      matchId: "m-1v1-naija",
      mode: "duel_1v1",
      participantIds: ["u1", "u2"],
      participantExposedFamilyIds: {
        u1: ["fam-nollywood"],
        u2: [],
      },
      bank: BANK,
      questionCount: 2,
      collections: [NAIJA_QUIZ_COLLECTION_ID],
      seed: "seed-naija",
      nowMs: 1_000,
    });

    expect(start.state.questions.some((q) => q.questionFamilyId === "fam-nollywood")).toBe(false);
    expect(start.state.questions).toHaveLength(2);

    // U1 answers first — answer must remain hidden from U1 and U2!
    const afterU1 = submitQuizArenaAnswer(start.state, {
      userId: "u1",
      selectedIndex: start.state.questions[0].correctIndex,
      occurredAtMs: 2_500,
    });
    expect(afterU1.roundAutoRevealed).toBe(false);

    const viewForU1BeforeReveal = projectQuizArenaForViewer(afterU1.nextState, {
      viewerRole: "contestant",
      viewerUserId: "u1",
      mode: "low_data",
    });
    const viewForU2BeforeReveal = projectQuizArenaForViewer(afterU1.nextState, {
      viewerRole: "contestant",
      viewerUserId: "u2",
      mode: "full_broadcast",
    });

    expect(viewForU1BeforeReveal.activeQuestion?.correctIndex).toBeUndefined();
    expect(viewForU1BeforeReveal.activeQuestion?.explanation).toBeUndefined();
    expect(viewForU2BeforeReveal.submissions["u1"]?.hasSubmitted).toBe(true);
    expect(viewForU2BeforeReveal.submissions["u1"]?.selectedIndex).toBeUndefined();

    // U2 submits slower -> round reveals and awards speed bonus cleanly
    const afterU2 = submitQuizArenaAnswer(afterU1.nextState, {
      userId: "u2",
      selectedIndex: start.state.questions[0].correctIndex,
      occurredAtMs: 6_000,
    });
    expect(afterU2.roundAutoRevealed).toBe(true);
    expect(afterU2.nextState.scores.u1).toBeGreaterThan(afterU2.nextState.scores.u2);

    const viewAfterReveal = projectQuizArenaForViewer(afterU2.nextState, {
      viewerRole: "spectator",
      mode: "low_data",
    });
    expect(viewAfterReveal.activeQuestion?.correctIndex).toBe(
      start.state.questions[0].correctIndex
    );

    const round2 = advanceQuizArenaQuestion(afterU2.nextState, 7_000);
    expect(round2.nextState.roundIndex).toBe(1);
    expect(round2.nextState.phase).toBe("round_open");
  });

  it("eliminates lowest scorer in elimination mode and determines final winner", () => {
    const init = createQuizArenaMatch({
      matchId: "m-elim-3",
      mode: "three_player",
      participantIds: ["p1", "p2", "p3"],
      participantExposedFamilyIds: { p1: [], p2: [], p3: [] },
      bank: BANK,
      questionCount: 2,
      seed: "seed-elim",
      nowMs: 1_000,
      config: { eliminateLowestAfterRound: true, questionDurationMs: 10_000 },
    });

    const correctIdx = init.state.questions[0].correctIndex;
    const wrongIdx = (correctIdx + 1) % 4;
    let s = submitQuizArenaAnswer(init.state, {
      userId: "p1",
      selectedIndex: correctIdx,
      occurredAtMs: 2_000,
    }).nextState;
    s = submitQuizArenaAnswer(s, {
      userId: "p2",
      selectedIndex: correctIdx,
      occurredAtMs: 4_000,
    }).nextState;
    // p3 times out at 11_000 (or wrong answer)
    s = submitQuizArenaAnswer(s, {
      userId: "p3",
      selectedIndex: wrongIdx,
      occurredAtMs: 5_000,
    }).nextState;

    expect(s.eliminatedUserIds).toEqual(["p3"]);

    const r2 = advanceQuizArenaQuestion(s, 12_000).nextState;
    expect(() =>
      submitQuizArenaAnswer(r2, { userId: "p3", selectedIndex: 0, occurredAtMs: 13_000 })
    ).toThrow(/eliminated/);

    // Timer force timeout completes final round
    const timedOut = revealQuizArenaRound(r2, { occurredAtMs: 22_000, forceTimeout: true });
    expect(timedOut.nextState.phase).toBe("completed");
    expect(timedOut.nextState.winnerId).toBe("p1");
  });
});
