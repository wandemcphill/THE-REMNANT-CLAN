import { describe, expect, it } from "vitest";
import SHARED_WORLD_KNOWLEDGE from "@/lib/quiz-packs/data/shared-world-knowledge.json";
import { loadPrivateCategoryShardSync } from "@/lib/quiz-arena/question-bank-disk";
import { SPECIFIC_CATEGORY_IDS } from "@/games/trc-quiz-arena/data/categories";

describe("shared multi-subject quiz knowledge bank", () => {
  const shards = Object.fromEntries(
    SPECIFIC_CATEGORY_IDS.map((category) => [category, loadPrivateCategoryShardSync(category)]),
  );
  const world = shards["world-knowledge"];
  const countries = shards.countries;
  const science = shards["science-education"];
  const history = shards.history;
  const bible = shards["bible-quiz"];
  const popCulture = shards["pop-culture"];
  const nigeria = shards["nigeria-general"];
  const technology = shards["tech-gaming"];
  const sports = shards.sports;
  const football = shards.football;
  const lagos = shards["lagos-culture"];
  const afrobeats = shards["afrobeats-music"];
  const nollywood = shards["nollywood-entertainment"];
  const animalFacts = SHARED_WORLD_KNOWLEDGE.filter((fact) => fact.arenaCategory === "world-knowledge");
  const geographyFacts = SHARED_WORLD_KNOWLEDGE.filter((fact) => fact.arenaCategory === "countries");
  const biologyFacts = SHARED_WORLD_KNOWLEDGE.filter((fact) => fact.domain === "biology");
  const expandedFacts = SHARED_WORLD_KNOWLEDGE.filter((fact) =>
    ["plant", "water-cycle", "geology", "history", "nigeria", "technology", "sport", "chemistry", "astronomy", "mathematics", "finance", "civics-law", "logic", "literature", "arts", "bible", "football", "lagos-culture", "afrobeats", "nollywood"].includes(fact.domain),
  );

  it("preserves the original World Knowledge and Countries question banks", () => {
    expect(world).toHaveLength(1_670);
    expect(countries).toHaveLength(2_741);
    expect(world.slice(0, 1_600).every((question) => !question.id.startsWith("shared-"))).toBe(true);
    expect(countries.slice(0, 2_720).every((question) => !question.id.startsWith("shared-"))).toBe(true);
    expect(animalFacts).toHaveLength(70);
    expect(geographyFacts).toHaveLength(21);
  });

  it("keeps the original Science questions and publishes plant, water-cycle and geology learning", () => {
    expect(science).toHaveLength(1_689);
    expect(science.slice(0, 1_601).every((question) => !question.id.startsWith("shared-"))).toBe(true);
    const added = science.filter((question) =>
      question.id.startsWith("shared-") && !question.id.startsWith("shared-science-"),
    );
    expect(added).toHaveLength(78);
    expect(expandedFacts.filter((fact) => fact.arenaCategory === "science-education")).toHaveLength(78);
  });

  it("publishes new African history, Nigerian geography, technology and sports questions", () => {
    expect(history).toHaveLength(1_700);
    expect(nigeria).toHaveLength(1_700);
    expect(technology).toHaveLength(1_633);
    expect(sports).toHaveLength(1_738);
    expect(popCulture).toHaveLength(1_579);
    expect(bible).toHaveLength(1_547);
    expect(expandedFacts.filter((fact) => fact.arenaCategory === "history")).toHaveLength(15);
    expect(expandedFacts.filter((fact) => fact.arenaCategory === "nigeria-general")).toHaveLength(20);
    expect(expandedFacts.filter((fact) => fact.arenaCategory === "tech-gaming")).toHaveLength(13);
    expect(expandedFacts.filter((fact) => fact.arenaCategory === "sports")).toHaveLength(10);
    expect(expandedFacts.filter((fact) => fact.arenaCategory === "pop-culture")).toHaveLength(20);
    expect(expandedFacts.filter((fact) => fact.arenaCategory === "bible-quiz")).toHaveLength(10);
    expect(expandedFacts.filter((fact) => fact.arenaCategory === "world-knowledge")).toHaveLength(20);
  });

  it("reuses animal-biology facts in both World Knowledge and Science", () => {
    expect(science.filter((question) => question.id.startsWith("shared-science-"))).toHaveLength(10);
    for (const fact of biologyFacts) {
      const question = science.find((item) => item.id === `shared-science-${fact.id}`);
      expect(question?.prompt).toBe(fact.sciencePrompt);
      expect(question?.options[question.correctIndex]).toBe(fact.answer);
      expect(question?.canonicalFactId).toBe(`shared-world:${fact.id}:science-education`);
    }
  });

  it("keeps every canonical fact linked to its answer, explanation and source", () => {
    for (const fact of SHARED_WORLD_KNOWLEDGE) {
      const shard = shards[fact.arenaCategory as keyof typeof shards];
      const question = shard.find((item) => item.id === `shared-${fact.id}`);
      expect(question, fact.id).toBeDefined();
      if (!question) continue;
      expect(question.canonicalFactId).toBe(`shared-world:${fact.id}`);
      expect(question.prompt).toBe(fact.prompt);
      expect(question.options).toHaveLength(4);
      expect(new Set(question.options.map((option) => option.toLowerCase())).size).toBe(4);
      expect(question.options[question.correctIndex]).toBe(fact.answer);
      expect(question.explanation).toBe(fact.explanation);
      expect(question.sourceRef.sourceId).toBe(fact.sourceId);
      expect(question.verificationStatus).toBe("verified");
    }
  });


  it("adds sourced specialist football, Lagos, Afrobeats and Nollywood learning", () => {
    expect(football).toHaveLength(1_644);
    expect(lagos).toHaveLength(1_710);
    expect(afrobeats).toHaveLength(1_628);
    expect(nollywood).toHaveLength(1_598);
    for (const fact of SHARED_WORLD_KNOWLEDGE.filter((item) =>
      ["football", "lagos-culture", "afrobeats", "nollywood"].includes(item.domain),
    )) {
      const shard = shards[fact.arenaCategory as keyof typeof shards];
      const question = shard.find((item) => item.id === `shared-${fact.id}`);
      expect(question?.prompt, fact.id).toBe(fact.prompt);
      expect(question?.options[question.correctIndex], fact.id).toBe(fact.answer);
      expect(question?.sourceRef.sourceId, fact.id).toBe(fact.sourceId);
      expect(question?.verificationStatus, fact.id).toBe("verified");
    }
  });

  it("contains no duplicate prompt or question IDs across the fourteen published Arena shards", () => {
    const allQuestions = SPECIFIC_CATEGORY_IDS.flatMap((category) => shards[category]);
    const normalizedPrompts = allQuestions.map((question) =>
      question.prompt.toLowerCase().replace(/[’'`]/g, "'").replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim(),
    );
    expect(new Set(normalizedPrompts).size).toBe(allQuestions.length);
    expect(new Set(allQuestions.map((question) => question.id)).size).toBe(allQuestions.length);
    expect(allQuestions).toHaveLength(24_995);
  });
});
