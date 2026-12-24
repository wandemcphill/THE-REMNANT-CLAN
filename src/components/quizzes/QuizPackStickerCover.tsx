import {
  Atom,
  BookOpen,
  Brain,
  Briefcase,
  Calculator,
  Cpu,
  Dna,
  FlaskConical,
  Globe,
  Landmark,
  Map,
  Music,
  Scale,
  ScrollText,
  Telescope,
  Trophy,
  Users,
  type LucideIcon,
} from "lucide-react";
import type { QuizPackMetadata, QuizPackId } from "@/lib/quiz-packs/types";
import { AnimatedStickerCover } from "@/components/discovery/AnimatedStickerCover";

const PACK_ART: Record<
  QuizPackId,
  { icon: LucideIcon; label: string; mark: string; surface: string; ink: string }
> = {
  bible_quiz: {
    icon: BookOpen, label: "SCRIPTURE", mark: "GENESIS · REVELATION",
    surface: "from-amber-950 via-[#32251c] to-[#10172c]", ink: "text-amber-200",
  },
  naija_culture: {
    icon: Landmark, label: "NAIJA HERITAGE", mark: "36 STATES + FCT",
    surface: "from-emerald-950 via-[#123b36] to-[#10172c]", ink: "text-emerald-200",
  },
  clan_trivia: {
    icon: Users, label: "CLAN KNOWLEDGE", mark: "TRC · SHOWS · CREATORS",
    surface: "from-violet-950 via-[#30204e] to-[#10172c]", ink: "text-violet-200",
  },
  general_knowledge: {
    icon: Globe, label: "WORLD TRIVIA", mark: "FACTS · PEOPLE · PLACES",
    surface: "from-sky-950 via-[#153b5b] to-[#10172c]", ink: "text-sky-200",
  },
  mathematics: {
    icon: Calculator, label: "MATHEMATICS", mark: "NUMBERS · EQUATIONS",
    surface: "from-blue-950 via-[#1b3470] to-[#10172c]", ink: "text-blue-200",
  },
  science_physics: {
    icon: Atom, label: "PHYSICS", mark: "FORCES · ENERGY · WAVES",
    surface: "from-cyan-950 via-[#16435a] to-[#10172c]", ink: "text-cyan-200",
  },
  science_chemistry: {
    icon: FlaskConical, label: "CHEMISTRY", mark: "ELEMENTS · REACTIONS",
    surface: "from-lime-950 via-[#2d451f] to-[#10172c]", ink: "text-lime-200",
  },
  science_biology: {
    icon: Dna, label: "BIOLOGY", mark: "LIFE · GENES · HEALTH",
    surface: "from-teal-950 via-[#16443f] to-[#10172c]", ink: "text-teal-200",
  },
  astronomy_space: {
    icon: Telescope, label: "SPACE & COSMOS", mark: "PLANETS · STARS · MISSIONS",
    surface: "from-indigo-950 via-[#202c61] to-[#10172c]", ink: "text-indigo-200",
  },
  world_geography: {
    icon: Map, label: "GEOGRAPHY", mark: "COUNTRIES · CAPITALS · MAPS",
    surface: "from-blue-950 via-[#1d4166] to-[#10172c]", ink: "text-blue-200",
  },
  world_history: {
    icon: ScrollText, label: "HISTORY", mark: "KINGDOMS · EVENTS · ERAS",
    surface: "from-orange-950 via-[#55311f] to-[#10172c]", ink: "text-orange-200",
  },
  computing_tech: {
    icon: Cpu, label: "TECH & CODING", mark: "CODE · NETWORKS · SECURITY",
    surface: "from-slate-950 via-[#24364e] to-[#10172c]", ink: "text-slate-200",
  },
  english_literature: {
    icon: BookOpen, label: "ENGLISH & LITERATURE", mark: "WORDS · IDIOMS · BOOKS",
    surface: "from-fuchsia-950 via-[#4b2350] to-[#10172c]", ink: "text-fuchsia-200",
  },
  business_finance: {
    icon: Briefcase, label: "BUSINESS & FINANCE", mark: "MARKETS · NUMBERS · VALUE",
    surface: "from-yellow-950 via-[#4c3d19] to-[#10172c]", ink: "text-yellow-200",
  },
  sports_athletics: {
    icon: Trophy, label: "SPORTS", mark: "AFCON · WORLD CUP · LEGENDS",
    surface: "from-red-950 via-[#4e2029] to-[#10172c]", ink: "text-red-200",
  },
  music_film_arts: {
    icon: Music, label: "MUSIC · FILM · ARTS", mark: "AFROBEATS · NOLLYWOOD",
    surface: "from-pink-950 via-[#522344] to-[#10172c]", ink: "text-pink-200",
  },
  law_civics: {
    icon: Scale, label: "LAW & CIVICS", mark: "RIGHTS · GOVERNMENT · LAW",
    surface: "from-slate-950 via-[#35404d] to-[#10172c]", ink: "text-slate-200",
  },
  logic_puzzles: {
    icon: Brain, label: "LOGIC & PUZZLES", mark: "PATTERNS · REASONING",
    surface: "from-purple-950 via-[#39245d] to-[#10172c]", ink: "text-purple-200",
  },
};

export function QuizPackStickerCover({ pack }: { pack: QuizPackMetadata }) {
  const art = PACK_ART[pack.id];
  const Icon = art.icon;

  return (
    <AnimatedStickerCover className="h-28 w-full rounded-xl">
      <div className={`relative flex h-full w-full items-center justify-center overflow-hidden rounded-xl bg-gradient-to-br ${art.surface}`}>
        <div className="absolute -left-5 -top-8 h-28 w-28 rounded-full bg-white/10 blur-2xl" />
        <div className="absolute -bottom-10 -right-3 h-28 w-28 rounded-full bg-white/10 blur-2xl" />
        <div className="relative z-10 flex flex-col items-center gap-1.5 text-center">
          <span className={`flex h-14 w-14 items-center justify-center rounded-[18px] border border-white/25 bg-black/25 shadow-[0_12px_26px_rgba(0,0,0,0.35)] ${art.ink}`}>
            <Icon className="h-8 w-8" strokeWidth={1.7} />
          </span>
          <span className="text-[9px] font-black uppercase tracking-[0.2em] text-white/85">
            {art.label}
          </span>
          <span className="text-[8px] font-bold tracking-wide text-white/60">
            {art.mark}
          </span>
        </div>
      </div>
    </AnimatedStickerCover>
  );
}
