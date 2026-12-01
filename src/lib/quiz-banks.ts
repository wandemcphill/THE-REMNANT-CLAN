import type { QuizTheme } from "@/types/database";
import { QUIZ_BANK_LABELS } from "@/lib/quiz-bank-labels";

export interface ReadyQuizQuestion {
  prompt: string;
  options: string[];
  correct_index: number;
  fun_fact: string;
}

/**
 * Answer keys live only in this server module. Do not import it from a client component.
 */
export const READY_QUIZ_BANKS: Record<QuizTheme, { questions: ReadyQuizQuestion[] }> = {
  bible_quiz: {
    questions: [
      {
        prompt: "Which young shepherd defeated Goliath with a sling and a smooth stone?",
        options: ["Samson", "David", "Gideon", "Joshua"],
        correct_index: 1,
        fun_fact: "1 Samuel 17 — Young David trusted in the Lord of Hosts!",
      },
      {
        prompt: "On which mountain did Moses receive the Ten Commandments?",
        options: ["Mount Carmel", "Mount Zion", "Mount Sinai", "Mount Ararat"],
        correct_index: 2,
        fun_fact: "Exodus 19–20 — God spoke with Moses on Mount Sinai!",
      },
      {
        prompt: "Who was swallowed by a great fish after fleeing from Nineveh?",
        options: ["Jonah", "Nahum", "Amos", "Micah"],
        correct_index: 0,
        fun_fact: "Jonah spent three days and three nights in the belly of the fish!",
      },
      {
        prompt: "What was Jesus's very first recorded miracle in the Gospel of John?",
        options: [
          "Walking on water",
          "Turning water into wine at Cana",
          "Healing blind Bartimaeus",
          "Calming the storm",
        ],
        correct_index: 1,
        fun_fact: "John 2:1–11 — Water turned into the finest wine at the wedding in Cana!",
      },
    ],
  },
  general_knowledge: {
    questions: [
      {
        prompt: "Which ocean lies along the coast of Lagos and West Africa?",
        options: ["Indian Ocean", "Pacific Ocean", "Atlantic Ocean", "Arctic Ocean"],
        correct_index: 2,
        fun_fact: "The Atlantic Ocean borders the entire West African coastline!",
      },
      {
        prompt: "How many minutes are there in two full hours?",
        options: ["100 minutes", "120 minutes", "140 minutes", "180 minutes"],
        correct_index: 1,
        fun_fact: "60 minutes × 2 = 120 minutes!",
      },
      {
        prompt: "Which fruit is famously green on the outside and bright red with black seeds inside?",
        options: ["Pineapple", "Mango", "Watermelon", "Papaya"],
        correct_index: 2,
        fun_fact: "Refreshing watermelon — 92% water!",
      },
      {
        prompt: "How many colors are in a classic rainbow?",
        options: ["5", "6", "7", "8"],
        correct_index: 2,
        fun_fact: "ROYGBIV — Red, Orange, Yellow, Green, Blue, Indigo, Violet!",
      },
    ],
  },
  naija_culture: {
    questions: [
      {
        prompt: "Which Nigerian state is known as the 'Coal City State'?",
        options: ["Enugu State", "Anambra State", "Plateau State", "Kogi State"],
        correct_index: 0,
        fun_fact: "Enugu is proudly celebrated as the Coal City State!",
      },
      {
        prompt: "Olumo Rock is a famous tourist landmark located in which city?",
        options: ["Akure", "Abeokuta", "Ilorin", "Osogbo"],
        correct_index: 1,
        fun_fact: "Olumo Rock is in Abeokuta, Ogun State!",
      },
      {
        prompt: "What is the official currency symbol of Nigeria?",
        options: ["₵", "₦", "£", "R"],
        correct_index: 1,
        fun_fact: "₦ — The Nigerian Naira!",
      },
      {
        prompt: "Which traditional fabric is popularly worn uniformly by families and friends at Nigerian owambe celebrations?",
        options: ["Tuxedo", "Aso-Ebi", "Kimono", "Poncho"],
        correct_index: 1,
        fun_fact: "Aso-Ebi brings unity, color, and celebration to every event!",
      },
    ],
  },
  clan_trivia: {
    questions: [
      {
        prompt: "What are Mumcy Imisi's daily signature TikTok LIVE show times?",
        options: ["9AM & 1PM", "2PM & 8PM", "6AM & 12PM", "4PM & 11PM"],
        correct_index: 1,
        fun_fact: "Mumcy Imisi goes LIVE Mon–Sun at 2PM or 8PM!",
      },
      {
        prompt: "What do we call generous people on TRC who step into Box Games and gift contestants across the boxes?",
        options: ["Gatekeepers", "Destiny Helpers", "Spectators", "Referees"],
        correct_index: 1,
        fun_fact: "Destiny Helpers bless people across Mumcy Imisi's Box Games!",
      },
    ],
  },
};

export function quizPackTitle(theme: QuizTheme, requested: string): string {
  const trimmed = requested.trim();
  if (trimmed) return trimmed;
  const label = QUIZ_BANK_LABELS[theme].label.replace(/^[^\s]+\s/, "");
  return `${label} — LIVE Round`;
}
