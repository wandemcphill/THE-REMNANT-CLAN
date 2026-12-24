import { describe, expect, it } from "vitest";
import SHARED_WORLD_KNOWLEDGE from "@/lib/quiz-packs/data/shared-world-knowledge.json";
import { loadPrivateCategoryShardSync } from "@/lib/quiz-arena/question-bank-disk";

describe("shared World Knowledge and animal-life questions", () => {
  const world = loadPrivateCategoryShardSync("world-knowledge");
  const countries = loadPrivateCategoryShardSync("countries");
  const animalFacts = SHARED_WORLD_KNOWLEDGE.filter((fact) => fact.arenaCategory === "world-knowledge");
  const geographyFacts = SHARED_WORLD_KNOWLEDGE.filter((fact) => fact.arenaCategory === "countries");

  it("publishes all 50 animal facts in World Knowledge without deleting the existing bank", () => {
    expect(world).toHaveLength(1_650);
    const added = world.filter((question) => question.id.startsWith("shared-"));
    expect(added).toHaveLength(50);
    expect(added.length).toBe(animalFacts.length);
  });

  it("publishes all 21 continents and physical-geography facts in Countries", () => {
    expect(countries).toHaveLength(2_741);
    const added = countries.filter((question) => question.id.startsWith("shared-"));
    expect(added).toHaveLength(21);
    expect(added.length).toBe(geographyFacts.length);
  });

  it("keeps every shared answer, option set and source linked to its canonical fact", () => {
    for (const fact of SHARED_WORLD_KNOWLEDGE) {
      const shard = fact.arenaCategory === "world-knowledge" ? world : countries;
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

  it("keeps the original question IDs and question records before the appended shared bank", () => {
    expect(world.slice(0, 1_600).every((question) => !question.id.startsWith("shared-"))).toBe(true);
    expect(countries.slice(0, 2_720).every((question) => !question.id.startsWith("shared-"))).toBe(true);
  });
});
