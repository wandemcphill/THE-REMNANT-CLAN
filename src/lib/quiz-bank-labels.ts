import type { QuizTheme } from "@/types/database";

export const QUIZ_BANK_LABELS: Record<
  QuizTheme,
  { label: string; badge: string }
> = {
  bible_quiz: { label: "📖 Bible Quiz Pack", badge: "Scripture & Stories" },
  general_knowledge: { label: "🌍 Fun General Knowledge", badge: "Everyday Trivia" },
  naija_culture: { label: "🇳🇬 Naija Culture & States", badge: "Culture & Lifestyle" },
  clan_trivia: { label: "🕊️ TRC & TikTok Show Trivia", badge: "Clan Fun" },
};
