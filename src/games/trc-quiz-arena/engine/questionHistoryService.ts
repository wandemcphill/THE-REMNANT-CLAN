import type { Difficulty, QuizCategoryId, QuizQuestion } from '../types';
import { createPrng, shuffleWithRng } from './prng';

export type QuestionExposureMode = 'solo' | 'daily' | 'tournament' | 'ELADA_LADDER';

export interface QuestionExposureRecord {
  questionId: string;
  canonicalFactId?: string;
  category: string;
  subcategory?: string;
  mode: QuestionExposureMode;
  matchId?: string;
  tournamentId?: string;
  exposedAtIso: string;
  outcome?: 'answered' | 'skipped' | 'timeout' | 'revealed';
}

export interface QuestionHistoryFilter {
  category?: string;
  subcategory?: string;
  mode?: QuestionExposureMode;
  tournamentId?: string;
}

export interface RecordExposureContext {
  mode: QuestionExposureMode;
  category?: string;
  subcategory?: string;
  matchId?: string;
  tournamentId?: string;
  outcome?: 'answered' | 'skipped' | 'timeout' | 'revealed';
  canonicalFactIdsByQuestionId?: Record<string, string | undefined>;
}

export interface FreshMatchConfiguration {
  questionPool: readonly QuizQuestion[];
  questionCount: number;
  category: QuizCategoryId;
  difficulty: Difficulty;
  subtopic?: string;
  tournamentId?: string;
  tournamentUsedQuestionIds?: readonly string[];
  seed?: number;
}

export type FreshMatchSelectionResult =
  | {
      ok: true;
      questions: QuizQuestion[];
      commonUnseenPoolSize: number;
      excludedSeenCount: number;
      excludedTournamentUsedCount: number;
    }
  | {
      ok: false;
      insufficientInventory: true;
      availableFreshCount: number;
      requiredCount: number;
      message: string;
    };

export interface QuestionHistoryService {
  getQuestionExposureHistory(
    userId: string,
    filters?: QuestionHistoryFilter
  ): QuestionExposureRecord[];
  recordQuestionExposure(
    userId: string,
    questionIds: readonly string[],
    context: RecordExposureContext
  ): void;
  getUnseenQuestions(
    userId: string,
    pool: readonly QuizQuestion[],
    filters?: { category?: QuizCategoryId; difficulty?: Difficulty; subtopic?: string }
  ): QuizQuestion[];
  getFreshQuestionsForMatch(
    participantUserIds: readonly string[],
    configuration: FreshMatchConfiguration
  ): FreshMatchSelectionResult;
  recordMatchQuestionExposure(
    matchId: string,
    questionId: string,
    participantUserIds: readonly string[],
    meta?: {
      category?: string;
      subcategory?: string;
      tournamentId?: string;
      canonicalFactId?: string;
      outcome?: 'answered' | 'skipped' | 'timeout' | 'revealed';
    }
  ): void;
  clearUserHistory(userId: string): void;
}

const STORAGE_PREFIX = 'trc_quiz_arena_qhist_v1_';

function safeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export class LocalQuestionHistoryService implements QuestionHistoryService {
  private memoryStore = new Map<string, Map<string, QuestionExposureRecord>>();
  private useLocalStorage: boolean;

  constructor(options?: { useLocalStorage?: boolean }) {
    this.useLocalStorage = options?.useLocalStorage ?? true;
  }

  private getUserMap(userId: string): Map<string, QuestionExposureRecord> {
    const cleanId = userId.trim();
    const existing = this.memoryStore.get(cleanId);
    if (existing) return existing;

    const map = new Map<string, QuestionExposureRecord>();
    if (this.useLocalStorage) {
      const storage = safeStorage();
      if (storage) {
        try {
          const raw = storage.getItem(`${STORAGE_PREFIX}${cleanId}`);
          if (raw) {
            const parsed = JSON.parse(raw) as QuestionExposureRecord[];
            if (Array.isArray(parsed)) {
              for (const rec of parsed) {
                if (rec && typeof rec.questionId === 'string') {
                  map.set(rec.questionId, rec);
                }
              }
            }
          }
        } catch {
          // ignore corrupted local entry
        }
      }
    }
    this.memoryStore.set(cleanId, map);
    return map;
  }

  private persistUserMap(userId: string, map: Map<string, QuestionExposureRecord>): void {
    const cleanId = userId.trim();
    this.memoryStore.set(cleanId, map);
    if (!this.useLocalStorage) return;
    const storage = safeStorage();
    if (!storage) return;
    try {
      storage.setItem(`${STORAGE_PREFIX}${cleanId}`, JSON.stringify(Array.from(map.values())));
    } catch {
      // ignore storage quota errors gracefully
    }
  }

  getQuestionExposureHistory(
    userId: string,
    filters?: QuestionHistoryFilter
  ): QuestionExposureRecord[] {
    const records = Array.from(this.getUserMap(userId).values());
    if (!filters) return records;
    return records.filter((rec) => {
      if (filters.category && filters.category !== 'mixed' && rec.category !== filters.category) {
        return false;
      }
      if (filters.subcategory && rec.subcategory !== filters.subcategory) {
        return false;
      }
      if (filters.mode && rec.mode !== filters.mode) {
        return false;
      }
      if (filters.tournamentId && rec.tournamentId !== filters.tournamentId) {
        return false;
      }
      return true;
    });
  }

  recordQuestionExposure(
    userId: string,
    questionIds: readonly string[],
    context: RecordExposureContext
  ): void {
    if (!userId || questionIds.length === 0) return;
    const map = this.getUserMap(userId);
    const nowIso = new Date().toISOString();
    let changed = false;

    for (const qId of questionIds) {
      if (!qId) continue;
      if (!map.has(qId)) {
        map.set(qId, {
          questionId: qId,
          canonicalFactId: context.canonicalFactIdsByQuestionId?.[qId],
          category: context.category ?? 'mixed',
          subcategory: context.subcategory,
          mode: context.mode,
          matchId: context.matchId,
          tournamentId: context.tournamentId,
          exposedAtIso: nowIso,
          outcome: context.outcome ?? 'revealed',
        });
        changed = true;
      }
    }

    if (changed) {
      this.persistUserMap(userId, map);
    }
  }

  getUnseenQuestions(
    userId: string,
    pool: readonly QuizQuestion[],
    filters?: { category?: QuizCategoryId; difficulty?: Difficulty; subtopic?: string }
  ): QuizQuestion[] {
    const map = this.getUserMap(userId);
    const seenFactIds = new Set<string>();
    for (const rec of map.values()) {
      if (rec.canonicalFactId) seenFactIds.add(rec.canonicalFactId);
    }

    return pool.filter((q) => {
      if (filters?.category && filters.category !== 'mixed' && q.category !== filters.category) {
        return false;
      }
      if (filters?.subtopic && filters.subtopic !== 'all' && q.subcategory !== filters.subtopic) {
        return false;
      }
      if (map.has(q.id)) return false;
      if (q.canonicalFactId && seenFactIds.has(q.canonicalFactId)) return false;
      return true;
    });
  }

  /**
   * Tournament & multiplayer fairness selector:
   * 1. Computes the strict intersection of questions unseen by EVERY participant in the match.
   * 2. Excludes any question already used in an earlier round/match of the same tournament.
   * 3. Prefers matching difficulty first, then fills smoothly from remaining unseen questions in the same category/subtopic.
   * 4. Returns a frozen deterministic sequence OR reports insufficient fresh inventory (NEVER silently repeats!).
   */
  getFreshQuestionsForMatch(
    participantUserIds: readonly string[],
    configuration: FreshMatchConfiguration
  ): FreshMatchSelectionResult {
    const {
      questionPool,
      questionCount,
      category,
      difficulty,
      subtopic,
      tournamentUsedQuestionIds = [],
      seed = Date.now(),
    } = configuration;

    const tournamentUsedSet = new Set<string>(tournamentUsedQuestionIds);
    const combinedSeenIds = new Set<string>();
    const combinedSeenFacts = new Set<string>();

    for (const uid of participantUserIds) {
      if (!uid) continue;
      const uMap = this.getUserMap(uid);
      for (const rec of uMap.values()) {
        combinedSeenIds.add(rec.questionId);
        if (rec.canonicalFactId) combinedSeenFacts.add(rec.canonicalFactId);
      }
    }

    const filteredScope = questionPool.filter((q) => {
      if (category !== 'mixed' && q.category !== category) return false;
      if (subtopic && subtopic !== 'all' && q.subcategory !== subtopic) return false;
      return true;
    });

    let excludedSeenCount = 0;
    let excludedTournamentUsedCount = 0;
    const commonUnseen: QuizQuestion[] = [];

    for (const q of filteredScope) {
      if (tournamentUsedSet.has(q.id)) {
        excludedTournamentUsedCount += 1;
        continue;
      }
      if (combinedSeenIds.has(q.id) || (q.canonicalFactId && combinedSeenFacts.has(q.canonicalFactId))) {
        excludedSeenCount += 1;
        continue;
      }
      commonUnseen.push(q);
    }

    if (commonUnseen.length < questionCount) {
      return {
        ok: false,
        insufficientInventory: true,
        availableFreshCount: commonUnseen.length,
        requiredCount: questionCount,
        message: `Only ${commonUnseen.length} fresh unseen questions remain across all match participants (${questionCount} required). Switch category, broaden subtopic, or reduce match length rather than repeating seen questions.`,
      };
    }

    const rng = createPrng(seed);
    const exactDiff = shuffleWithRng(
      commonUnseen.filter((q) => q.difficulty === difficulty),
      rng
    );
    const otherDiff = shuffleWithRng(
      commonUnseen.filter((q) => q.difficulty !== difficulty),
      rng
    );
    const ordered = [...exactDiff, ...otherDiff].slice(0, questionCount);

    return {
      ok: true,
      questions: ordered,
      commonUnseenPoolSize: commonUnseen.length,
      excludedSeenCount,
      excludedTournamentUsedCount,
    };
  }

  recordMatchQuestionExposure(
    matchId: string,
    questionId: string,
    participantUserIds: readonly string[],
    meta?: {
      category?: string;
      subcategory?: string;
      tournamentId?: string;
      canonicalFactId?: string;
      outcome?: 'answered' | 'skipped' | 'timeout' | 'revealed';
    }
  ): void {
    for (const uid of participantUserIds) {
      if (!uid) continue;
      this.recordQuestionExposure(uid, [questionId], {
        mode: meta?.tournamentId ? 'tournament' : 'solo',
        category: meta?.category,
        subcategory: meta?.subcategory,
        matchId,
        tournamentId: meta?.tournamentId,
        outcome: meta?.outcome ?? 'revealed',
        canonicalFactIdsByQuestionId: meta?.canonicalFactId
          ? { [questionId]: meta.canonicalFactId }
          : undefined,
      });
    }
  }

  clearUserHistory(userId: string): void {
    const cleanId = userId.trim();
    this.memoryStore.delete(cleanId);
    if (!this.useLocalStorage) return;
    const storage = safeStorage();
    if (storage) {
      try {
        storage.removeItem(`${STORAGE_PREFIX}${cleanId}`);
      } catch {
        // ignore
      }
    }
  }
}

export const defaultQuestionHistoryService: QuestionHistoryService =
  new LocalQuestionHistoryService({ useLocalStorage: true });
