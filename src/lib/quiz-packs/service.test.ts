import { describe, expect, it } from "vitest";
import { INVENTIONS } from "@/lib/quiz-packs/data/sports-arts-finance-law-gk";
import {
  ALL_QUIZ_PACK_IDS,
  QUIZ_PACK_CATALOG,
  QUIZ_PACK_COUNTS,
  TOTAL_QUIZ_PACK_QUESTIONS,
} from "@/lib/quiz-packs/catalog";
import {
  drawPackQuestions,
  getCanonicalPackQuestionFamilyId,
  getPackQuestionAt,
  getPackQuestionById,
  signPracticeToken,
  toArenaQuestionRecords,
  toChaseQuestionItems,
  verifyPracticeToken,
} from "@/lib/quiz-packs/service";

describe("TRC Multi-Field Quiz Question Packs Engine (560,131+ addressable variants)", () => {
  it("exposes 18 fields and accurately counts generated question variations", () => {
    expect(QUIZ_PACK_CATALOG.length).toBe(18);
    expect(ALL_QUIZ_PACK_IDS.length).toBe(18);
    expect(TOTAL_QUIZ_PACK_QUESTIONS).toBe(560_131);
    for (const pack of QUIZ_PACK_CATALOG) {
      expect(pack.questionCount).toBe(QUIZ_PACK_COUNTS[pack.id]);
      expect(pack.questionCount).toBeGreaterThanOrEqual(4_000);
    }
  });

  it("generates valid, four-option questions at boundary and sampled indices", () => {
    for (const packId of ALL_QUIZ_PACK_IDS) {
      const size = QUIZ_PACK_COUNTS[packId];
      const sampleIndices = [
        0,
        1,
        7,
        42,
        199,
        1_024,
        Math.floor(size / 3),
        Math.floor(size / 2),
        size - 2,
        size - 1,
      ];
      for (const idx of sampleIndices) {
        const q = getPackQuestionAt(packId, idx);
        expect(q.id).toBe(`qpk:${packId}:${idx}`);
        expect(q.packId).toBe(packId);
        expect(q.prompt.trim().length).toBeGreaterThan(10);
        expect(q.explanation.trim().length).toBeGreaterThan(8);
        expect(q.options).toHaveLength(4);
        expect(q.correctIndex).toBeGreaterThanOrEqual(0);
        expect(q.correctIndex).toBeLessThanOrEqual(3);

        const normalized = new Set(q.options.map((o) => o.trim().toLowerCase()));
        expect(normalized.size).toBe(4);
        expect(q.prompt).not.toContain("NaN");
        expect(q.prompt).not.toContain("undefined");
        expect(q.explanation).not.toContain("NaN");
        expect(q.explanation).not.toContain("undefined");
        expect(getPackQuestionById(q.id)).toEqual(q);
      }
    }
  });


  it("deduplicates generated prompt and answer variants even when distractors rotate", () => {
    const first = getPackQuestionAt("general_knowledge", 0);
    const rotated = getPackQuestionAt("general_knowledge", 4 * INVENTIONS.length);
    expect(first.prompt).toBe(rotated.prompt);
    expect(first.options[first.correctIndex]).toBe(rotated.options[rotated.correctIndex]);
    expect(first.questionFamilyId).not.toBe(rotated.questionFamilyId);
    expect(getCanonicalPackQuestionFamilyId(first)).toBe(getCanonicalPackQuestionFamilyId(rotated));
  });

  it("reuses one canonical animal fact across General Knowledge and Biology", () => {
    const general = getPackQuestionAt("general_knowledge", 28_000);
    const biology = getPackQuestionAt("science_biology", 24_000);
    expect(general.prompt).toBe("What is a young goat called?");
    expect(general.prompt).toBe(biology.prompt);
    expect(general.questionFamilyId).toBe(biology.questionFamilyId);
    expect(general.options[general.correctIndex]).toBe("Kid");
    expect(biology.options[biology.correctIndex]).toBe("Kid");
  });

  it("reuses continent and geography facts across General Knowledge and Geography", () => {
    const general = getPackQuestionAt("general_knowledge", 28_050);
    const geography = getPackQuestionAt("world_geography", 52_000);
    expect(general.prompt).toBe("Which continent has the greatest land area?");
    expect(general.prompt).toBe(geography.prompt);
    expect(general.questionFamilyId).toBe(geography.questionFamilyId);
    expect(general.options[general.correctIndex]).toBe("Asia");
    expect(geography.options[geography.correctIndex]).toBe("Asia");
  });

  it("includes animal-life and geography learning themes in the shared pools", () => {
    const animal = getPackQuestionAt("science_biology", 24_011);
    const groupName = getPackQuestionAt("general_knowledge", 28_028);
    const geography = getPackQuestionAt("world_geography", 52_020);
    expect(animal.subcategory).toBe("animal_life");
    expect(groupName.prompt).toContain("collective noun");
    expect(geography.prompt).toContain("Alps");
  });


  it("shares plant science, weather, geology and history across their relevant packs", () => {
    const plantGeneral = getPackQuestionAt("general_knowledge", 28_071);
    const plantBiology = getPackQuestionAt("science_biology", 24_050);
    expect(plantGeneral.prompt).toBe("What is the main purpose of photosynthesis for a green plant?");
    expect(plantGeneral.questionFamilyId).toBe(plantBiology.questionFamilyId);

    const waterPhysics = getPackQuestionAt("science_physics", 36_000);
    const waterGeneral = getPackQuestionAt("general_knowledge", 28_084);
    expect(waterPhysics.prompt).toBe(waterGeneral.prompt);
    expect(waterPhysics.questionFamilyId).toBe(waterGeneral.questionFamilyId);

    const geology = getPackQuestionAt("world_geography", 52_021);
    const geologyPhysics = getPackQuestionAt("science_physics", 36_015);
    expect(geology.questionFamilyId).toBe(geologyPhysics.questionFamilyId);

    const history = getPackQuestionAt("world_history", 32_000);
    const historyGeneral = getPackQuestionAt("general_knowledge", 28_113);
    expect(history.prompt).toBe(historyGeneral.prompt);
    expect(history.questionFamilyId).toBe(historyGeneral.questionFamilyId);
  });

  it("extends Naija, computing and sports packs while preserving their previous final indices", () => {
    expect(getPackQuestionAt("naija_culture", 26_000).prompt).toBe("Which country lies directly west of Nigeria?");
    expect(getPackQuestionAt("computing_tech", 44_000).prompt).toBe("What does the Domain Name System (DNS) do on the Internet?");
    expect(getPackQuestionAt("sports_athletics", 20_000).prompt).toBe("Modern lawn tennis was codified in which country during the 1870s?");
    expect(getPackQuestionAt("naija_culture", 25_999).id).toBe("qpk:naija_culture:25999");
    expect(getPackQuestionAt("computing_tech", 43_999).id).toBe("qpk:computing_tech:43999");
    expect(getPackQuestionAt("sports_athletics", 19_999).id).toBe("qpk:sports_athletics:19999");
  });


  it("extends chemistry, astronomy, maths, money, civics, logic, literature, arts and Bible packs", () => {
    expect(getPackQuestionAt("science_chemistry", 40_000).prompt).toBe("What does an element's atomic number tell you?");
    expect(getPackQuestionAt("astronomy_space", 18_000).prompt).toBe("What type of astronomical object is the Sun?");
    expect(getPackQuestionAt("mathematics", 90_000).prompt).toBe("Which statement correctly describes a prime number?");
    expect(getPackQuestionAt("business_finance", 28_000).prompt).toBe("What is a personal budget designed to help someone do?");
    expect(getPackQuestionAt("law_civics", 15_000).prompt).toBe("Which three branches of government are established by Nigeria's constitutional structure?");
    expect(getPackQuestionAt("logic_puzzles", 28_000).prompt).toBe("In a valid deductive argument, what follows if all its premises are true?");
    expect(getPackQuestionAt("english_literature", 32_000).prompt).toBe("What is a metaphor?");
    expect(getPackQuestionAt("music_film_arts", 18_000).prompt).toBe("What distinguishes sculpture from a typical flat painting?");
    expect(getPackQuestionAt("bible_quiz", 24_000).prompt).toBe("Which book opens the Bible?");
    expect(getPackQuestionAt("science_chemistry", 39_999).id).toBe("qpk:science_chemistry:39999");
    expect(getPackQuestionAt("astronomy_space", 17_999).id).toBe("qpk:astronomy_space:17999");
  });


  it("extends Naija, Sports and Music packs with specialist Lagos, football, Afrobeats and Nollywood facts", () => {
    expect(getPackQuestionAt("sports_athletics", 20_010).prompt).toBe("Under the current Laws of the Game, is a player penalised merely for standing in an offside position?");
    expect(getPackQuestionAt("naija_culture", 26_010).prompt).toBe("What is a historic Yoruba name associated with Lagos Island and the old city of Lagos?");
    expect(getPackQuestionAt("music_film_arts", 18_010).prompt).toBe("Which statement best distinguishes Fela Kuti's Afrobeat from contemporary Afrobeats?");
    expect(getPackQuestionAt("music_film_arts", 18_024).prompt).toBe("In what year was the term 'Nollywood' first coined, according to Oxford Bibliographies?");
    expect(getPackQuestionAt("sports_athletics", 20_009).id).toBe("qpk:sports_athletics:20009");
    expect(getPackQuestionAt("naija_culture", 26_009).id).toBe("qpk:naija_culture:26009");
    expect(getPackQuestionAt("music_film_arts", 18_009).id).toBe("qpk:music_film_arts:18009");
  });


  it("includes the current 2026/27 delayed-restart and substitution rules in the Sports pack", () => {
    expect(getPackQuestionAt("sports_athletics", 20_023).prompt).toBe("Under the 2026/27 Laws, what may the referee use when a throw-in is being excessively delayed?");
    expect(getPackQuestionAt("sports_athletics", 20_027).prompt).toBe("If a substituted player does not leave within the 2026/27 ten-second limit, when may the replacement enter?");
    expect(getPackQuestionAt("sports_athletics", 20_022).id).toBe("qpk:sports_athletics:20022");
  });


  it("extends applied Football, Lagos, Afrobeats and Nollywood practice scenarios without changing earlier indices", () => {
    expect(getPackQuestionAt("sports_athletics", 20_028).prompt).toBe("An attacker is in an offside position. A defender has time, a clear view and control, then deliberately attempts a clearance but miskicks it to that attacker. Has the defender's deliberate play normally reset the offside phase?");
    expect(getPackQuestionAt("sports_athletics", 20_040).prompt).toBe("A player takes a corner kick and, after the ball has clearly moved, touches it again before any other player does. What is the restart?");
    expect(getPackQuestionAt("naija_culture", 26_025).prompt).toBe("In the historical IBILE grouping used for Lagos' former administrative divisions, what do the letters refer to?");
    expect(getPackQuestionAt("naija_culture", 26_037).prompt).toBe("What problem is the Lagos First and Last Mile bus scheme designed to solve for commuters?");
    expect(getPackQuestionAt("music_film_arts", 18_038).prompt).toBe("In an Afrobeat arrangement, a short rhythmic figure repeats steadily through much of the performance. What is this repeated musical pattern called?");
    expect(getPackQuestionAt("music_film_arts", 18_050).prompt).toBe("Cambridge's Afrobeat analysis describes a rhythm section centred around one tonal area while the horn section plays a fourth or fifth away. What harmonic feature does this illustrate?");
    expect(getPackQuestionAt("music_film_arts", 18_051).prompt).toBe("A film is generally suitable for viewing, but some scenes may be unsuitable for young children. Which NFVCB symbol best communicates that parents should guide younger viewers?");
    expect(getPackQuestionAt("music_film_arts", 18_063).prompt).toBe("A film has received an age classification, but the company wants to distribute or exhibit films commercially. What additional regulatory requirement does NFVCB identify?");
    expect(getPackQuestionAt("sports_athletics", 20_027).id).toBe("qpk:sports_athletics:20027");
    expect(getPackQuestionAt("naija_culture", 26_024).id).toBe("qpk:naija_culture:26024");
    expect(getPackQuestionAt("music_film_arts", 18_037).id).toBe("qpk:music_film_arts:18037");
  });

  it("distributes correct answers across A/B/C/D without index bias", () => {
    const counts = [0, 0, 0, 0];
    const drawn = drawPackQuestions({
      count: 200,
      seed: "balance-check-2026",
    });
    expect(drawn).toHaveLength(200);
    for (const q of drawn) counts[q.correctIndex] += 1;
    for (const slotCount of counts) {
      expect(slotCount).toBeGreaterThanOrEqual(25);
      expect(slotCount).toBeLessThanOrEqual(75);
    }
  });

  it("deduplicates question families and honors excludeFamilyIds", () => {
    const batch1 = drawPackQuestions({
      packIds: ["mathematics", "world_geography", "science_chemistry"],
      count: 40,
      seed: "dedup-test-1",
    });
    expect(batch1).toHaveLength(40);
    const fam1 = new Set(batch1.map((q) => q.questionFamilyId));
    expect(fam1.size).toBe(40);

    const batch2 = drawPackQuestions({
      packIds: ["mathematics", "world_geography", "science_chemistry"],
      count: 40,
      seed: "dedup-test-1",
      excludeFamilyIds: fam1,
    });
    expect(batch2).toHaveLength(40);
    for (const q of batch2) expect(fam1.has(q.questionFamilyId)).toBe(false);
  });

  it("converts cleanly into Arena QuestionRecords and CHASE QuestionItems", () => {
    const drawn = drawPackQuestions({
      packIds: ["naija_culture", "bible_quiz", "computing_tech"],
      count: 15,
      seed: "adapter-test",
    });
    const arena = toArenaQuestionRecords(drawn);
    const chase = toChaseQuestionItems(drawn);
    expect(arena).toHaveLength(15);
    expect(chase).toHaveLength(15);
    expect(arena[0].reviewStatus).toBe("approved");
    expect(chase[0].options).toHaveLength(4);
    expect(["opt_a", "opt_b", "opt_c", "opt_d"]).toContain(chase[0].correctOptionId);
  });

  it("signs and verifies practice tokens and rejects tampered payloads", () => {
    const token = signPracticeToken({
      ids: ["qpk:mathematics:10", "qpk:bible_quiz:25"],
      issuedAt: Date.now(),
      packId: "all_mixed",
      difficulty: "mixed",
    });
    const verified = verifyPracticeToken(token);
    expect(verified).not.toBeNull();
    expect(verified?.ids).toEqual(["qpk:mathematics:10", "qpk:bible_quiz:25"]);

    const tampered = `${token.slice(0, -3)}XYZ`;
    expect(verifyPracticeToken(tampered)).toBeNull();
    expect(getPackQuestionById("qpk:nonexistent:0")).toBeNull();
    expect(getPackQuestionById("qpk:mathematics:9999999")).toBeNull();
  });
});
