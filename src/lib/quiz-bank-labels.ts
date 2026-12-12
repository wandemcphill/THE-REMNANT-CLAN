import type { QuizTheme } from "@/types/database";
import { QUIZ_PACK_CATALOG } from "@/lib/quiz-packs/catalog";

export const QUIZ_BANK_LABELS: Record<
  QuizTheme,
  { label: string; badge: string; questionCount: number }
> = Object.fromEntries(
  QUIZ_PACK_CATALOG.map((pack) => [
    pack.id,
    {
      label: pack.title,
      badge: pack.badge,
      questionCount: pack.questionCount,
    },
  ]),
) as Record<QuizTheme, { label: string; badge: string; questionCount: number }>;
