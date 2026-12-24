import Link from "next/link";
import {
  ArrowRight,
  BookOpen,
  Brain,
  Sparkles,
  Swords,
} from "lucide-react";
import {
  QUIZ_PACK_CATALOG,
  TOTAL_QUIZ_PACK_QUESTIONS,
} from "@/lib/quiz-packs/catalog";
import { ACCENT_STYLES, TRC_QUIZ_EXPERIENCES } from "@/lib/products/catalog";
import { AnimatedStickerCover } from "@/components/discovery/AnimatedStickerCover";
import { QuizExperienceStickerCover } from "@/components/quizzes/QuizExperienceStickerCover";
import { LivePlayersBadge } from "@/components/games/LiveGamePresence";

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
              Choose Your TRC Quiz Experience
            </h1>
            <p className="max-w-2xl text-sm text-[#C9D6EE] leading-relaxed">
              Every format has its own place: competitive quiz games, hosted quiz shows, live companion
              rounds, and solo practice. Pick the experience you want to play.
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
                <span>LIVE Companion · {liveSessionCount} live now</span>
              </a>
            </div>
          </div>

          <div className="lg:col-span-4">
            <AnimatedStickerCover className="h-44 rounded-2xl border border-white/15">
              <div className="relative h-full w-full overflow-hidden rounded-2xl bg-[#080F24]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/quiz-show/studio_backdrop.webp"
                  alt=""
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
            </AnimatedStickerCover>
          </div>
        </div>
      </div>

      {/* Distinct quiz categories — each experience stays independently discoverable. */}
      {([
        {
          id: "competitive",
          title: "Competitive Quiz Games",
          description: "Answer questions, compete against other members, and climb the rankings.",
        },
        {
          id: "shows",
          title: "Quiz Shows & Live Experiences",
          description: "Join hosted studio formats and live audience quiz sessions.",
        },
        {
          id: "practice",
          title: "Solo Practice & Learning",
          description: "Build knowledge across the TRC question library at your own pace.",
        },
      ] as const).map((section) => {
        const items = TRC_QUIZ_EXPERIENCES.filter((experience) => experience.section === section.id);
        if (items.length === 0) return null;
        return (
          <section key={section.id} aria-labelledby={`quiz-section-${section.id}`} className="space-y-3">
            <div className="flex flex-wrap items-end justify-between gap-2 border-b border-white/10 pb-3">
              <div>
                <h2 id={`quiz-section-${section.id}`} className="font-display text-xl font-black text-white">{section.title}</h2>
                <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">{section.description}</p>
              </div>
              <span className="text-[11px] font-bold text-slate-400">{items.length} {items.length === 1 ? "experience" : "experiences"}</span>
            </div>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {items.map((exp) => {
                const style = ACCENT_STYLES[exp.accent];
                return (
                  <Link
                    key={exp.id}
                    href={exp.href}
                    className="group flex min-h-full flex-col overflow-hidden rounded-2xl border border-white/10 bg-[var(--trc-surface)] transition hover:border-white/25"
                  >
                    <QuizExperienceStickerCover experience={exp} />
                    <div className="flex flex-1 flex-col gap-3 p-4 sm:p-5">
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`inline-block rounded-full border px-2.5 py-1 text-[10px] font-black uppercase ${style.badge}`}>{exp.badge}</span>
                          <LivePlayersBadge activityId={exp.id} compact />
                        </div>
                        <h3 className="font-display text-base font-black text-white transition group-hover:text-[#99BDFF]">{exp.title}</h3>
                        <p className="text-xs leading-relaxed text-[var(--trc-ink-muted)]">{exp.description}</p>
                      </div>
                      <div className="space-y-1.5">
                        <p className="text-[10px] font-black uppercase tracking-[0.16em] text-[#99BDFF]">What you can do</p>
                        <ul className="space-y-1.5">
                          {exp.highlights.map((highlight) => (
                            <li key={highlight} className="flex items-start gap-2 text-[11px] leading-relaxed text-[var(--trc-ink-soft)]">
                              <span aria-hidden="true" className="mt-0.5 text-[#2CEAA3]">✦</span>
                              <span>{highlight}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                      <div className="mt-auto space-y-1 border-t border-white/10 pt-3">
                        <p className="text-[10px] text-slate-400">{exp.accessLabel}</p>
                        <span className={`inline-flex items-center gap-1 text-xs font-extrabold ${style.text}`}>
                          {exp.ctaLabel} <ArrowRight className="h-3.5 w-3.5" />
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
    </section>
  );
}
