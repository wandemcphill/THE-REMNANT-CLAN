import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Brain,
  Flame,
  Gamepad2,
  Sparkles,
  Swords,
  Trophy,
} from "lucide-react";
import {
  QUIZ_PACK_CATALOG,
  TOTAL_QUIZ_PACK_QUESTIONS,
} from "@/lib/quiz-packs/catalog";
import { ACCENT_STYLES, TRC_QUIZ_EXPERIENCES } from "@/lib/products/catalog";

/**
 * Top-level Quiz discovery experience mounted on /quizzes, unifying TRC's real
 * quiz formats without building a parallel quiz engine.
 */
export function QuizDiscoveryBanner({
  liveSessionCount,
  isAuthenticated,
}: {
  liveSessionCount: number;
  isAuthenticated: boolean;
}) {
  return (
    <section className="space-y-5">
      <div className="trc-hero-mesh relative overflow-hidden rounded-3xl border border-[#FF5A36]/40 p-6 sm:p-8">
        <div className="pointer-events-none absolute -top-16 -right-16 h-60 w-60 rounded-full bg-[#FF5A36]/22 blur-3xl" />
        <div className="relative z-10 grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-center">
          <div className="lg:col-span-8 space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#FF5A36]/45 bg-[#FF5A36]/18 px-3 py-1 text-[11px] font-black uppercase tracking-[0.18em] text-[#FFB09D]">
                <Brain className="h-3.5 w-3.5" /> TRC Quiz Destination
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-[#2CEAA3]/40 bg-[#10B981]/16 px-3 py-1 text-[11px] font-extrabold text-[#6EE7B7]">
                <Sparkles className="h-3.5 w-3.5" />
                {TOTAL_QUIZ_PACK_QUESTIONS.toLocaleString()} Questions ·{" "}
                {QUIZ_PACK_CATALOG.length} Fields
              </span>
            </div>

            <h1 className="font-display text-3xl sm:text-4xl font-black tracking-tight text-white leading-tight">
              Live Quizzes, Solo Practice, CHASE &amp; 1v1 Trivia Arena
            </h1>
            <p className="max-w-2xl text-sm text-[#C9D6EE] leading-relaxed">
              Jump straight into free server-graded practice across 18 subjects without
              registering, play host-led LIVE companion rounds below, or enter ranked CHASE
              and Naija Quiz Arena matchmaking.
            </p>

            <div className="flex flex-wrap items-center gap-2.5 pt-1">
              <a
                href="#practice-studio"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#10B981] px-4 py-2.5 text-xs font-black text-[#04130D] hover:brightness-110 transition"
              >
                <BookOpen className="h-4 w-4" />
                <span>Start Free 18-Field Practice</span>
              </a>
              <a
                href="#live-quizzes"
                className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#FF5A36] px-4 py-2.5 text-xs font-extrabold text-white hover:brightness-110 transition"
              >
                <span>LIVE Companion ({liveSessionCount})</span>
              </a>
              <Link href="/chase" className="trc-btn-quiet text-xs">
                <Flame className="h-3.5 w-3.5 text-[#F5C542]" />
                <span>CHASE Pursuit</span>
              </Link>
              <Link href="/arena" className="trc-btn-quiet text-xs">
                <Gamepad2 className="h-3.5 w-3.5 text-[#6BA0FF]" />
                <span>1v1 Quiz Arena</span>
              </Link>
              <Link href="/leaderboards" className="trc-btn-quiet text-xs">
                <Trophy className="h-3.5 w-3.5 text-[#F5C542]" />
                <span>Rankings</span>
              </Link>
            </div>
          </div>

          <div className="lg:col-span-4 relative overflow-hidden rounded-2xl border border-white/15 bg-[#080F24] h-44">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/quiz-show/studio_backdrop.webp"
              alt="TRC Quiz Show Broadcast Stage"
              className="h-full w-full object-cover opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-[#060B1A] via-[#060B1A]/35 to-transparent" />
            <div className="absolute bottom-3 left-3 right-3 flex items-end justify-between gap-2">
              <div>
                <p className="text-[10px] font-black uppercase tracking-wider text-[#F5C542]">
                  {isAuthenticated ? "Signed-In Competitor" : "Open Public Discovery"}
                </p>
                <p className="font-display text-sm font-bold text-white">
                  {isAuthenticated
                    ? "Your scores sync to live leaderboards"
                    : "Practice free now · Sign in to save scores"}
                </p>
              </div>
              <Swords className="h-4 w-4 text-[#FF8568] shrink-0" />
            </div>
          </div>
        </div>
      </div>

      {/* Format Directory Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {TRC_QUIZ_EXPERIENCES.map((exp) => {
          const style = ACCENT_STYLES[exp.accent];
          return (
            <Link
              key={exp.id}
              href={exp.href}
              className="group rounded-2xl border border-white/10 bg-[var(--trc-surface)] p-4 hover:border-white/25 transition flex flex-col justify-between gap-3"
            >
              <div className="space-y-1.5">
                <span
                  className={`inline-block rounded-full border px-2 py-0.5 text-[10px] font-black uppercase ${style.badge}`}
                >
                  {exp.badge}
                </span>
                <h2 className="font-display text-sm font-black text-white group-hover:text-[#99BDFF] transition">
                  {exp.title}
                </h2>
                <p className="text-xs text-[var(--trc-ink-muted)] line-clamp-2">
                  {exp.description}
                </p>
              </div>
              <span className={`inline-flex items-center gap-1 text-xs font-extrabold ${style.text}`}>
                {exp.ctaLabel} <ArrowRight className="h-3.5 w-3.5" />
              </span>
            </Link>
          );
        })}
      </div>
    </section>
  );
}
