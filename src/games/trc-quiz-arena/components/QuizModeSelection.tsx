import React from 'react';
import { ArrowRight, Gauge, ShieldCheck, Timer, Trophy } from 'lucide-react';
import { QUIZ_ARENA_SCORING } from '../config/scoringConfig';
import type { CompetitiveMode } from '../types';

interface QuizModeSelectionProps {
  selectedMode: CompetitiveMode;
  onSelectMode: (mode: CompetitiveMode) => void;
}

const SpeedStopwatchGraphic: React.FC = () => (
  <svg
    width="60"
    height="60"
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
    className="shrink-0"
  >
    <circle cx="32" cy="32" r="30" fill="#1E1712" stroke="#F5B731" strokeWidth="2" />
    <circle cx="32" cy="32" r="24" fill="#F5B731" fillOpacity="0.14" />
    <rect x="27" y="10" width="10" height="4" rx="2" fill="#FDE68A" />
    <line x1="32" y1="14" x2="32" y2="18" stroke="#FDE68A" strokeWidth="2.2" />
    <circle cx="32" cy="35" r="16" fill="#0F172A" stroke="#F5B731" strokeWidth="2.2" />
    <path
      d="M32 23 A12 12 0 0 1 43.2 31"
      stroke="#10B981"
      strokeWidth="3"
      strokeLinecap="round"
    />
    <line x1="32" y1="35" x2="40" y2="28" stroke="#FDE68A" strokeWidth="2.4" strokeLinecap="round" />
    <circle cx="32" cy="35" r="2.6" fill="#F5B731" />
    <text x="32" y="45" fill="#FDE68A" fontSize="6.8" fontWeight="900" textAnchor="middle">+200</text>
  </svg>
);

const RiskRewardGraphic: React.FC = () => (
  <svg
    width="60"
    height="60"
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
    className="shrink-0"
  >
    <circle cx="32" cy="32" r="30" fill="#0B1838" stroke="#38BDF8" strokeWidth="2" />
    <circle cx="32" cy="32" r="24" fill="#38BDF8" fillOpacity="0.12" />
    <rect x="15" y="16" width="14" height="11" rx="3" fill="#17306B" stroke="#38BDF8" strokeWidth="1.4" />
    <rect x="35" y="16" width="14" height="11" rx="3" fill="#17306B" stroke="#F5B731" strokeWidth="1.4" />
    <rect x="15" y="30" width="14" height="11" rx="3" fill="#17306B" stroke="#A855F7" strokeWidth="1.4" />
    <rect x="35" y="30" width="14" height="11" rx="3" fill="#17306B" stroke="#F97360" strokeWidth="1.4" />
    <rect x="17" y="45" width="30" height="8" rx="4" fill="#0F2933" stroke="#10B981" strokeWidth="1.4" />
    <text x="22" y="24" fill="#FFFFFF" fontSize="8" fontWeight="800" textAnchor="middle">A</text>
    <text x="42" y="24" fill="#FFFFFF" fontSize="8" fontWeight="800" textAnchor="middle">B</text>
    <text x="22" y="38" fill="#FFFFFF" fontSize="8" fontWeight="800" textAnchor="middle">C</text>
    <text x="42" y="38" fill="#FFFFFF" fontSize="8" fontWeight="800" textAnchor="middle">D</text>
    <text x="32" y="51" fill="#6EE7B7" fontSize="6.5" fontWeight="800" textAnchor="middle">SKIP 0</text>
  </svg>
);

const EladaBriefcaseLadderGraphic: React.FC = () => (
  <svg
    width="60"
    height="60"
    viewBox="0 0 64 64"
    fill="none"
    aria-hidden="true"
    className="shrink-0"
  >
    <circle cx="32" cy="32" r="30" fill="#1A150D" stroke="#F5B731" strokeWidth="2" />
    <circle cx="32" cy="32" r="24" fill="#F5B731" fillOpacity="0.12" />
    {/* Suspended mini TRC Briefcase */}
    <path d="M27 14V11.5C27 10.5 28 10 29 10H35C36 10 37 10.5 37 11.5V14" stroke="#FEF08A" strokeWidth="1.6" />
    <rect x="20" y="14" width="24" height="13" rx="2.5" fill="#F5B731" stroke="#FEF9C3" strokeWidth="1.3" />
    <text x="32" y="23" fill="#070B1A" fontSize="7.5" fontWeight="900" textAnchor="middle">TRC</text>
    {/* Twin Vertical Ladders Below */}
    <line x1="21" y1="31" x2="21" y2="52" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
    <line x1="29" y1="31" x2="29" y2="52" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
    <line x1="21" y1="35" x2="29" y2="35" stroke="#10B981" strokeWidth="1.8" />
    <line x1="21" y1="41" x2="29" y2="41" stroke="#10B981" strokeWidth="1.8" />
    <line x1="21" y1="47" x2="29" y2="47" stroke="#10B981" strokeWidth="1.8" />

    <line x1="35" y1="31" x2="35" y2="52" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
    <line x1="43" y1="31" x2="43" y2="52" stroke="#94A3B8" strokeWidth="2" strokeLinecap="round" />
    <line x1="35" y1="35" x2="43" y2="35" stroke="#F5B731" strokeWidth="1.8" />
    <line x1="35" y1="41" x2="43" y2="41" stroke="#F5B731" strokeWidth="1.8" />
    <line x1="35" y1="47" x2="43" y2="47" stroke="#F5B731" strokeWidth="1.8" />
  </svg>
);

export const QuizModeSelection: React.FC<QuizModeSelectionProps> = ({
  selectedMode,
  onSelectMode,
}) => {
  return (
    <section
      data-testid="mode-selection-section"
      aria-label="Choose your competitive quiz mode"
      className="w-full"
    >
      <div className="mb-3.5 flex flex-wrap items-end justify-between gap-2">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.22em] text-[#F5B731]">
            Three Official Broadcast Formats
          </div>
          <h1 className="trc-display mt-0.5 text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            Choose Your Competitive Mode
          </h1>
        </div>
        <div className="text-xs text-slate-300">
          Universal Speed Scoring: 0–{QUIZ_ARENA_SCORING.fullPointsWindowSeconds}s{' '}
          <span className="trc-mono font-bold text-emerald-300">
            +{QUIZ_ARENA_SCORING.correctAnswerBasePoints}
          </span>{' '}
          (−{QUIZ_ARENA_SCORING.pointsDecayPerSecond}/s after{' '}
          {QUIZ_ARENA_SCORING.fullPointsWindowSeconds}s) · Wrong{' '}
          <span className="trc-mono font-bold text-[#F97360]">
            −{QUIZ_ARENA_SCORING.wrongAnswerPenalty}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* MODE 1: SPEED CHALLENGE */}
        <article
          data-testid="mode-card-speed-challenge"
          className={`trc-topic-card flex flex-col justify-between rounded-2xl border-2 p-5 transition-all ${
            selectedMode === 'SPEED_CHALLENGE'
              ? 'border-[#F5B731] bg-gradient-to-br from-[#2B1B14]/95 via-[#171636]/96 to-[#0B112B]/98 shadow-[0_18px_46px_rgba(245,183,49,0.18)]'
              : 'border-slate-700/75 bg-gradient-to-br from-[#19152E]/95 via-[#101638]/96 to-[#090F27]/98 hover:border-[#F5B731]/70'
          }`}
        >
          <div>
            <div className="flex items-center gap-3">
              <SpeedStopwatchGraphic />
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-[#F5B731]">
                  <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Mode 1 · Simultaneous Speed</span>
                </div>
                <h2 className="trc-display mt-0.5 text-xl font-extrabold text-white leading-tight">
                  SPEED CHALLENGE
                </h2>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-amber-200/85">
                  Every Second Matters
                </div>
              </div>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-slate-200">
              Everyone gets the same question. Answer correctly and quickly to earn the highest
              points. Every second matters.
            </p>

            <ul className="mt-3 space-y-1.5 text-xs text-slate-300 border-t border-white/10 pt-3">
              <li className="flex items-center gap-2">
                <Timer className="w-3.5 h-3.5 text-[#F5B731] shrink-0" aria-hidden="true" />
                <span>
                  <strong className="text-white">Simultaneous independent play</strong> — shared
                  count-up stopwatch ({QUIZ_ARENA_SCORING.responseDeadlineSeconds}s limit)
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
                <span>
                  <strong className="text-emerald-300">
                    +{QUIZ_ARENA_SCORING.correctAnswerBasePoints} pts
                  </strong>{' '}
                  in first {QUIZ_ARENA_SCORING.fullPointsWindowSeconds}s, then{' '}
                  <strong className="text-white">
                    −{QUIZ_ARENA_SCORING.pointsDecayPerSecond} pts/sec
                  </strong>
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F97360] shrink-0" aria-hidden="true" />
                <span>
                  Wrong ={' '}
                  <strong className="text-[#F97360]">
                    −{QUIZ_ARENA_SCORING.wrongAnswerPenalty} pts
                  </strong>{' '}
                  · Timeout = <strong className="text-slate-100">0</strong> ·{' '}
                  <strong className="text-slate-100">No Skip</strong>
                </span>
              </li>
            </ul>
          </div>

          <button
            type="button"
            data-testid="select-mode-speed-challenge"
            data-start="true"
            onClick={() => onSelectMode('SPEED_CHALLENGE')}
            className="trc-btn-gold mt-5 inline-flex w-full items-center justify-center gap-2 min-h-[48px] rounded-xl px-4 py-2.5 text-sm font-extrabold cursor-pointer whitespace-nowrap"
          >
            <Gauge className="w-4 h-4" aria-hidden="true" />
            <span>PLAY SPEED CHALLENGE</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </article>

        {/* MODE 2: RISK & REWARD — ANSWER OR SKIP */}
        <article
          data-testid="mode-card-risk-reward"
          className={`trc-topic-card flex flex-col justify-between rounded-2xl border-2 p-5 transition-all ${
            selectedMode === 'RISK_REWARD'
              ? 'border-[#38BDF8] bg-gradient-to-br from-[#0F244D]/96 via-[#0E1A40]/96 to-[#08102B]/98 shadow-[0_18px_46px_rgba(56,189,248,0.18)]'
              : 'border-slate-700/75 bg-gradient-to-br from-[#0D1C3D]/95 via-[#0B1533]/96 to-[#080E25]/98 hover:border-[#38BDF8]/70'
          }`}
        >
          <div>
            <div className="flex items-center gap-3">
              <RiskRewardGraphic />
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-sky-300">
                  <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Mode 2 · Simultaneous Strategy</span>
                </div>
                <h2 className="trc-display mt-0.5 text-xl font-extrabold text-white leading-tight">
                  RISK &amp; REWARD
                </h2>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-sky-200/85">
                  Answer or Skip
                </div>
              </div>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-slate-200">
              Every contestant answers independently on the shared count-up stopwatch. Move fast for
              maximum speed points, or <strong className="text-emerald-300">Skip safely for 0</strong>{' '}
              to dodge a <strong className="text-[#F97360]">−150</strong> hit.
            </p>

            <ul className="mt-3 space-y-1.5 text-xs text-slate-300 border-t border-white/10 pt-3">
              <li className="flex items-center gap-2">
                <Timer className="w-3.5 h-3.5 text-sky-300 shrink-0" aria-hidden="true" />
                <span>
                  <strong className="text-white">Same universal speed formula</strong> — +
                  {QUIZ_ARENA_SCORING.correctAnswerBasePoints} in 0–
                  {QUIZ_ARENA_SCORING.fullPointsWindowSeconds}s, then −
                  {QUIZ_ARENA_SCORING.pointsDecayPerSecond}/s
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
                <span>
                  <strong className="text-emerald-300">Skip anytime = 0 pts</strong> (zero gain,
                  zero penalty)
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F97360] shrink-0" aria-hidden="true" />
                <span>
                  Wrong answer ={' '}
                  <strong className="text-[#F97360]">
                    −{QUIZ_ARENA_SCORING.wrongAnswerPenalty} pts
                  </strong>{' '}
                  · Simultaneous reveal after all lock
                </span>
              </li>
            </ul>
          </div>

          <button
            type="button"
            data-testid="select-mode-risk-reward"
            onClick={() => onSelectMode('RISK_REWARD')}
            className="trc-btn-primary mt-5 inline-flex w-full items-center justify-center gap-2 min-h-[48px] rounded-xl px-4 py-2.5 text-sm font-extrabold cursor-pointer whitespace-nowrap"
          >
            <ShieldCheck className="w-4 h-4" aria-hidden="true" />
            <span>PLAY RISK &amp; REWARD</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </article>

        {/* MODE 3: ELADA MATCH — LADDER MATCH */}
        <article
          data-testid="mode-card-elada-ladder"
          className={`trc-topic-card flex flex-col justify-between rounded-2xl border-2 p-5 transition-all ${
            selectedMode === 'ELADA_LADDER'
              ? 'border-emerald-400 bg-gradient-to-br from-[#0E2924]/96 via-[#161B3A]/96 to-[#090F28]/98 shadow-[0_18px_46px_rgba(16,185,129,0.2)]'
              : 'border-amber-400/55 bg-gradient-to-br from-[#1C1910]/95 via-[#10183B]/96 to-[#080E25]/98 hover:border-[#F5B731]'
          }`}
        >
          <div>
            <div className="flex items-center gap-3">
              <EladaBriefcaseLadderGraphic />
              <div>
                <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300">
                  <Trophy className="w-3.5 h-3.5 text-[#F5B731]" aria-hidden="true" />
                  <span>Mode 3 · Multiplayer Climb</span>
                </div>
                <h2 className="trc-display mt-0.5 text-xl font-extrabold text-white leading-tight">
                  ELADA MATCH
                </h2>
                <div className="text-[11px] font-semibold uppercase tracking-wider text-[#FDE68A]">
                  LADDER MATCH
                </div>
              </div>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-slate-200">
              Choose your questions. Challenge your opponents. Climb the ladders. Be the first to
              grab the <strong className="text-[#FDE68A]">TRC briefcase</strong>!
            </p>

            <ul className="mt-3 space-y-1.5 text-xs text-slate-300 border-t border-white/10 pt-3">
              <li className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F5B731] shrink-0" aria-hidden="true" />
                <span>
                  <strong className="text-white">12-rung vertical ladders</strong> + universal speed
                  scoring under one TRC Briefcase
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" aria-hidden="true" />
                <span>
                  <strong className="text-white">Stage 1:</strong> Pick tiles (7 turns, Skip ok) ·{' '}
                  <strong className="text-white">Stage 2:</strong> Nominate rivals (5 turns, no Skip)
                </span>
              </li>
              <li className="flex items-center gap-2">
                <span className="h-1.5 w-1.5 rounded-full bg-[#F97360] shrink-0" aria-hidden="true" />
                <span>
                  <strong className="text-white">Stage 3:</strong> Simultaneous Sudden Death until
                  Rung 12 · <strong className="text-amber-200">Fastest Time Breaks Ties</strong>
                </span>
              </li>
            </ul>
          </div>

          <button
            type="button"
            data-testid="select-mode-elada-ladder"
            onClick={() => onSelectMode('ELADA_LADDER')}
            className="mt-5 inline-flex w-full items-center justify-center gap-2 min-h-[48px] rounded-xl border-2 border-[#F5B731] bg-gradient-to-r from-[#2D210B] via-[#3A2B0E] to-[#1A2A24] px-4 py-2.5 text-sm font-extrabold text-[#FEF08A] hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
          >
            <Trophy className="w-4 h-4 text-[#F5B731]" aria-hidden="true" />
            <span>PLAY ELADA MATCH</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </article>
      </div>
    </section>
  );
};
