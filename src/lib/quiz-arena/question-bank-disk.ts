import fs from "node:fs";
import path from "node:path";
import { registerQuestionBankServerReader } from "@/games/trc-quiz-arena/data/questionBankLoader";
import type { PublishedQuizQuestion } from "@/games/trc-quiz-arena/data/countrySubtopics";
import { SPECIFIC_CATEGORY_IDS } from "@/games/trc-quiz-arena/data/categories";
import type { SpecificCategoryId } from "@/games/trc-quiz-arena/types";

let initialized = false;
const diskShardCache = new Map<SpecificCategoryId, PublishedQuizQuestion[]>();

function readQuizArenaJsonFromDisk(relativePath: string): unknown | null {
  const cleanRel = relativePath.replace(/^\/+/, "");

  // Answer-bearing question shards reside strictly in private server directory `data/`
  if (cleanRel.startsWith("data/trc-quiz-arena/shards/")) {
    const fileName = path.basename(cleanRel);
    const privatePath = path.join(/*turbopackIgnore: true*/ process.cwd(), "data", "trc-quiz-arena", "shards", fileName);
    if (fs.existsSync(privatePath)) {
      return JSON.parse(fs.readFileSync(privatePath, "utf8")) as unknown;
    }
    return null;
  }

  // Non-secret metadata manifests & 195-country registry reside under `public/data/`
  if (cleanRel.startsWith("data/trc-quiz-arena/")) {
    const fileName = path.basename(cleanRel);
    const publicPath = path.join(/*turbopackIgnore: true*/ process.cwd(), "public", "data", "trc-quiz-arena", fileName);
    if (fs.existsSync(publicPath)) {
      return JSON.parse(fs.readFileSync(publicPath, "utf8")) as unknown;
    }
  }

  return null;
}

export function initQuestionBankDiskReader(): void {
  if (initialized) return;
  registerQuestionBankServerReader((relativePath) =>
    readQuizArenaJsonFromDisk(relativePath)
  );
  initialized = true;
}

export function loadPrivateCategoryShardSync(
  category: SpecificCategoryId
): PublishedQuizQuestion[] {
  const cached = diskShardCache.get(category);
  if (cached) return cached;

  const parsed = readQuizArenaJsonFromDisk(
    `data/trc-quiz-arena/shards/${category}.json`
  );
  if (Array.isArray(parsed)) {
    const typed = parsed as PublishedQuizQuestion[];
    diskShardCache.set(category, typed);
    return typed;
  }
  return [];
}

export function loadAllPrivateShardsSync(): PublishedQuizQuestion[] {
  return SPECIFIC_CATEGORY_IDS.flatMap((cat) =>
    loadPrivateCategoryShardSync(cat)
  );
}
