import React from 'react';
import { ArrowRight, Gauge, Play, ShieldCheck, SkipForward } from 'lucide-react';
import type { Contestant, GameConfig, HostMood } from '../types';
import { CATEGORY_LABEL_MAP, DIFFICULTY_META } from '../data/categories';
import { TRC_QUIZ_ARENA_SCORING } from '../config/scoringConfig';
import { QuizArenaHost } from './QuizArenaHost';
import { ContestantPodiums } from './ContestantPodiums';

interface QuizReadyScreenProps {
  config: GameConfig;
  contestants: Contestant[];
  readyBeat: 'host' | 'contestants';
  hostMood: HostMood;
  dailyTitle?: string;
  dailyEdition?: number;
  dailyQuestionCount?: number;
  onAdvanceBeat: () => void;
  onBeginCountdown: () => void;
}

export const QuizReadyScreen: React.FC<QuizReadyScreenProps> = ({
  config,
  contestants,
  readyBeat,
  hostMood,
  dailyTitle,
  dailyEdition,
  dailyQuestionCount,
  onAdvanceBeat,
  onBeginCountdown,
}) => {
  const catMeta = CATEGORY_LABEL_MAP[config.category];
  const diffMeta = DIFFICULTY_META[config.difficulty];
  const displayQuestions = dailyQuestionCount ?? config.roundLength;
  const isSpeedChallenge = config.competitiveMode === 'SPEED_CHALLENGE';
  const deadlineSeconds =
    config.responseDeadlineSeconds ?? TRC_QUIZ_ARENA_SCORING.responseDeadlineSeconds;

  return (
    <div
      data-testid="ready-screen"
      className="mx-auto flex w-full max-w-5xl flex-col gap-4 sm:gap-5 trc-panel-enter"
    >
      {/* Show Banner Summary */}
      <div className="trc-panel-strong rounded-2xl p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <div
            className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-widest ${
              isSpeedChallenge ? 'text-[#F5B731]' : 'text-sky-300'
            }`}
          >
            {isSpeedChallenge ? (
              <Gauge className="w-3.5 h-3.5" aria-hidden="true" />
            ) : (
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            )}
            <span>
              {isSpeedChallenge
                ? 'SPEED CHALLENGE — SIMULTANEOUS RACE'
                : 'RISK & REWARD — ANSWER OR SKIP'}
              {dailyTitle ? ` · Daily #${dailyEdition ?? 1}` : ''}
            </span>
          </div>
          <h2 className="trc-display mt-1 text-2xl sm:text-3xl font-extrabold text-white">
            {dailyTitle ?? catMeta?.label ?? config.category}
          </h2>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs sm:text-sm text-slate-300">
            <span className="font-semibold text-[#F5B731]">
              {displayQuestions} Questions
            </span>
            <span aria-hidden="true">·</span>
            <span>{diffMeta.label} Difficulty</span>
            <span aria-hidden="true">·</span>
            <span>{contestants.length} Contestants</span>
            <span aria-hidden="true">·</span>
            <span className="trc-mono text-slate-200">
              {isSpeedChallenge
                ? `${deadlineSeconds}s Limit · 0–5s +200 pts · Wrong −${TRC_QUIZ_ARENA_SCORING.wrongAnswerPenalty} · No Skip`
                : `${deadlineSeconds}s Limit · 0–5s +200 pts · Wrong −${TRC_QUIZ_ARENA_SCORING.wrongAnswerPenalty} · Skip = 0`}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2.5">
          {readyBeat === 'host' && (
            <button
              type="button"
              onClick={onAdvanceBeat}
              className="trc-btn-ghost inline-flex items-center gap-2 min-h-[46px] rounded-xl px-4 py-2.5 text-sm font-semibold text-white cursor-pointer whitespace-nowrap"
            >
              <span>Meet Contestants</span>
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </button>
          )}

          <button
            type="button"
            data-testid="begin-countdown-btn"
            onClick={onBeginCountdown}
            className="trc-btn-gold inline-flex items-center gap-2 min-h-[46px] rounded-xl px-5 py-2.5 text-sm font-extrabold cursor-pointer whitespace-nowrap"
          >
            {readyBeat === 'host' ? (
              <>
                <SkipForward className="w-4 h-4" aria-hidden="true" />
                <span>Start Countdown</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>I’m Ready — Start Countdown</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Host Presentation */}
      <QuizArenaHost
        hostId={config.selectedHostId}
        mood={hostMood}
        context={{
          competitiveMode: config.competitiveMode,
          totalQuestions: displayQuestions,
          categoryLabel: catMeta?.label ?? 'Mixed Categories',
        }}
      />

      {/* Contestant Podium Introductions */}
      <div>
        <div className="mb-2.5 flex items-baseline justify-between gap-2 px-1">
          <h3 className="trc-display text-sm font-bold uppercase tracking-wider text-slate-200">
            On Stage Tonight ({contestants.length} Contestants)
          </h3>
          <span className="text-xs text-slate-400">
            Computer rivals are clearly labeled simulated AI contestants
          </span>
        </div>
        <ContestantPodiums contestants={contestants} mode="stage" />
      </div>
    </div>
  );
};
