export type QuizPackId =
  | "bible_quiz"
  | "general_knowledge"
  | "naija_culture"
  | "clan_trivia"
  | "mathematics"
  | "science_physics"
  | "science_chemistry"
  | "science_biology"
  | "astronomy_space"
  | "world_geography"
  | "world_history"
  | "computing_tech"
  | "english_literature"
  | "business_finance"
  | "sports_athletics"
  | "music_film_arts"
  | "law_civics"
  | "logic_puzzles";

export type QuizPackDifficulty = "easy" | "medium" | "hard";

export interface QuizPackMetadata {
  id: QuizPackId;
  title: string;
  shortTitle: string;
  badge: string;
  description: string;
  /** Practical question types learners can practise in this field. */
  highlights: readonly string[];
  fieldGroup:
    | "Faith & Community"
    | "Nigeria & Culture"
    | "STEM & Computing"
    | "Humanities & World"
    | "Business, Law & Sports";
  subcategories: readonly string[];
  questionCount: number;
}

export interface CanonicalPackQuestion {
  /** Stable addressable ID: e.g. `qpk:mathematics:000142` */
  id: string;
  /** Canonical fact family ID for cross-match deduplication */
  questionFamilyId: string;
  packId: QuizPackId;
  category: string;
  subcategory: string;
  difficulty: QuizPackDifficulty;
  prompt: string;
  options: [string, string, string, string];
  correctIndex: 0 | 1 | 2 | 3;
  explanation: string;
  source: string;
}

export interface DrawPackQuestionsInput {
  packIds?: readonly QuizPackId[];
  count: number;
  difficulty?: QuizPackDifficulty | "mixed";
  seed: string;
  excludeFamilyIds?: ReadonlySet<string>;
}
