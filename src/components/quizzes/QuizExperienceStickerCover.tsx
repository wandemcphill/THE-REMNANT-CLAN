import Image from "next/image";
import {
  Brain,
  Coins,
  Radio,
  Swords,
  Trophy,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { QuizExperienceItem } from "@/lib/products/catalog";
import { AnimatedStickerCover } from "@/components/discovery/AnimatedStickerCover";

const EXPERIENCE_ART: Record<
  QuizExperienceItem["id"],
  { icon: LucideIcon; caption: string; glow: string; wordmark: string }
> = {
  "practice-studio": {
    icon: Brain,
    caption: "THINK · LEARN · IMPROVE",
    glow: "from-emerald-500/35 via-cyan-500/20 to-transparent",
    wordmark: "18-FIELD PRACTICE",
  },
  "live-companion": {
    icon: Radio,
    caption: "PLAY ALONG LIVE",
    glow: "from-rose-500/35 via-orange-500/20 to-transparent",
    wordmark: "LIVE COMPANION",
  },
  "trc-quiz-arena": {
    icon: Trophy,
    caption: "TAKE THE STAGE",
    glow: "from-amber-400/35 via-yellow-500/20 to-transparent",
    wordmark: "TRC QUIZ ARENA",
  },
  chase: {
    icon: Swords,
    caption: "OUTTHINK THE CHASER",
    glow: "from-violet-500/35 via-fuchsia-500/20 to-transparent",
    wordmark: "CHASE PURSUIT",
  },
  "quiz-arena": {
    icon: Zap,
    caption: "RACE THE CLOCK",
    glow: "from-blue-500/35 via-cyan-400/20 to-transparent",
    wordmark: "NAIJA QUIZ ARENA",
  },
  "drop-zone": {
    icon: Coins,
    caption: "ANSWER · PUSH · WIN",
    glow: "from-yellow-400/35 via-orange-500/20 to-transparent",
    wordmark: "DROP ZONE",
  },
};

export function QuizExperienceStickerCover({
  experience,
}: {
  experience: QuizExperienceItem;
}) {
  const art = EXPERIENCE_ART[experience.id];
  const Icon = art.icon;

  return (
    <AnimatedStickerCover className="h-36 w-full">
      <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-[#080F24]">
        {experience.image ? (
          <Image
            src={experience.image}
            alt=""
            fill
            sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
            className="object-cover opacity-45"
          />
        ) : null}
        <div className={`absolute inset-0 bg-gradient-to-br ${art.glow}`} />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_45%,rgba(255,255,255,0.12),transparent_55%)]" />
        <div className="relative z-10 flex flex-col items-center gap-1.5 text-center">
          <span className="flex h-[68px] w-[68px] items-center justify-center rounded-[22px] border border-white/35 bg-[#091229]/85 text-white shadow-[0_16px_34px_rgba(0,0,0,0.45)]">
            <Icon className="h-9 w-9 drop-shadow-[0_4px_12px_rgba(255,255,255,0.28)]" strokeWidth={1.8} />
          </span>
          <span className="text-[9px] font-black uppercase tracking-[0.2em] text-white/90">
            {art.caption}
          </span>
        </div>
        <div className="absolute bottom-2 left-3 right-3 flex items-center justify-between gap-2">
          <span className="rounded-full border border-white/20 bg-black/45 px-2.5 py-1 text-[9px] font-black tracking-[0.16em] text-white">
            {art.wordmark}
          </span>
          <span className="text-lg font-black leading-none text-white/80">✦</span>
        </div>
      </div>
    </AnimatedStickerCover>
  );
}
