"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { SpectatorViewMode } from "@/lib/arena/projection";
import type { ProjectedGameShowView } from "@/lib/games/game-show";
import {
  adaptProjectedQuizShowToContestant,
  adaptProjectedQuizShowToSpectator,
  isViewerActiveContestant,
  optionIdFromIndex,
  optionIndexFromId,
  viewerAnswerPermission,
  type QuizShowStudioProfile,
  type ScoreDeltaMark,
} from "@/lib/games/quiz-show-studio-adapter";
import {
  QuizContestantStage,
  QuizSpectatorStage,
  SoundEngine,
  type AnswerOptionId,
} from "@/games/trc-arena-quiz-show";
import "@/games/trc-arena-quiz-show/quiz-show.css";
import "@/games/trc-arena-quiz-show/quiz-show-trc.css";

export interface QuizShowStudioHostProps {
  view: ProjectedGameShowView;
  mode: SpectatorViewMode;
  viewerUserId?: string | null;
  contestantNames?: Record<string, string>;
  profilesById?: Record<string, QuizShowStudioProfile | undefined>;
  secondsLeft?: number | null;
  audienceCount?: number;
  actionBusy?: boolean;
  muted?: boolean;
  onBuzz?: () => void;
  /** `kind` tells the room which server action to dispatch (turn answer vs. buzz-steal answer). */
  onSubmitOption?: (optionIndex: number, kind: "turn" | "buzz") => void;
}

type Role = "contestant" | "spectator";

/** Tracks per-contestant score changes so the podium can animate "+20" / "-5" badges. */
function useScoreDeltas(view: ProjectedGameShowView): Record<string, ScoreDeltaMark | undefined> {
  const prev = useRef<Record<string, number>>({});
  const seqRef = useRef(0);
  const [marks, setMarks] = useState<Record<string, ScoreDeltaMark | undefined>>({});

  useEffect(() => {
    const next: Record<string, ScoreDeltaMark | undefined> = {};
    let changed = false;
    for (const c of view.contestants) {
      const before = prev.current[c.userId];
      if (before !== undefined && before !== c.score) {
        seqRef.current += 1;
        next[c.userId] = { delta: c.score - before, seq: seqRef.current };
        changed = true;
      }
      prev.current[c.userId] = c.score;
    }
    if (changed) setMarks((m) => ({ ...m, ...next }));
  }, [view]);

  return marks;
}

/**
 * Host bridge: Arena `ProjectedGameShowView` -> Eko Prime Arena studio stages.
 *
 * - Viewer is an active contestant -> private contestant stage (question + A/B/C/D + buzzer).
 * - Everyone else (spectators, eliminated players) -> zero-leak spectator stage: the question is
 *   sealed until the server's `round_reveal` phase.
 * Server scoring/buzzer fairness remain in `src/lib/games/game-show.ts`.
 */
export function QuizShowStudioHost({
  view,
  mode,
  viewerUserId,
  contestantNames = {},
  profilesById = {},
  secondsLeft = null,
  audienceCount = 0,
  actionBusy = false,
  muted = false,
  onBuzz,
  onSubmitOption,
}: QuizShowStudioHostProps) {
  const lowData = mode === "low_data";
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  useEffect(() => {
    try {
      setPrefersReducedMotion(window.matchMedia("(prefers-reduced-motion: reduce)").matches);
    } catch {
      setPrefersReducedMotion(false);
    }
  }, []);
  const reducedMotion = lowData || prefersReducedMotion;

  const role: Role = isViewerActiveContestant(view, viewerUserId) ? "contestant" : "spectator";
  const scoreDeltas = useScoreDeltas(view);

  // Client-local record of the option the viewer already submitted for this question.
  const questionKey = `${view.currentQuestion?.questionId ?? "none"}:${view.round}`;
  const [submitted, setSubmitted] = useState<{ key: string; option: AnswerOptionId } | null>(null);
  const submittedOption = submitted && submitted.key === questionKey ? submitted.option : null;

  const contestantData = useMemo(
    () =>
      role === "contestant"
        ? adaptProjectedQuizShowToContestant(
            {
              view,
              viewerUserId,
              playerNames: contestantNames,
              profilesById,
              secondsLeft,
              scoreDeltas,
            },
            { submittedOptionId: submittedOption },
          )
        : null,
    [role, view, viewerUserId, contestantNames, profilesById, secondsLeft, scoreDeltas, submittedOption],
  );
  const spectatorData = useMemo(
    () =>
      role === "spectator"
        ? adaptProjectedQuizShowToSpectator({
            view,
            viewerUserId,
            playerNames: contestantNames,
            profilesById,
            secondsLeft,
            scoreDeltas,
            audienceCount,
          })
        : null,
    [role, view, viewerUserId, contestantNames, profilesById, secondsLeft, scoreDeltas, audienceCount],
  );

  // Latest callbacks/permissions for imperative stage handlers (avoids re-creating stages).
  const live = useRef({ view, viewerUserId, actionBusy, onBuzz, onSubmitOption, muted });
  live.current = { view, viewerUserId, actionBusy, onBuzz, onSubmitOption, muted };

  const mountRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const soundRef = useRef<SoundEngine | null>(null);
  const contestantStageRef = useRef<QuizContestantStage | null>(null);
  const spectatorStageRef = useRef<QuizSpectatorStage | null>(null);
  const backdropRef = useRef<{
    setViewMode(m: "contestant" | "spectator" | "controls"): void;
    setSettings(lowData: boolean, reduced: boolean): void;
    triggerFx(e: { type: "BUZZ" | "CORRECT" | "INCORRECT" | "REVEAL" | "VIEW_CHANGE" }): void;
    resize(): void;
    dispose(): void;
  } | null>(null);

  // Audio: unlock on the first real gesture only; theme music stays off.
  useEffect(() => {
    const unlock = () => {
      if (!soundRef.current) soundRef.current = new SoundEngine();
      soundRef.current.setMuted(live.current.muted);
      soundRef.current.unlock();
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
    window.addEventListener("pointerdown", unlock);
    window.addEventListener("keydown", unlock);
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
      soundRef.current?.dispose();
      soundRef.current = null;
    };
  }, []);

  useEffect(() => {
    soundRef.current?.setMuted(muted || lowData);
  }, [muted, lowData]);

  // Create / swap the imperative stage when the viewer role changes.
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    mount.textContent = "";

    if (role === "contestant") {
      const stage = new QuizContestantStage({
        onBuzz: () => {
          const { actionBusy: busy, onBuzz: cb } = live.current;
          if (busy || !cb) return;
          cb(); // the surge cue plays when the server confirms the buzz (phase effect below)
        },
        onSelectOption: (optionId) => {
          const { view: v, viewerUserId: uid, actionBusy: busy, onSubmitOption: cb } = live.current;
          const kind = viewerAnswerPermission(v, uid);
          if (busy || !cb || !kind) return;
          const index = optionIndexFromId(optionId);
          if (index < 0) return;
          soundRef.current?.playLockIn();
          setSubmitted({
            key: `${v.currentQuestion?.questionId ?? "none"}:${v.round}`,
            option: optionId,
          });
          cb(index, kind);
        },
        // Lifeline is a studio-prototype feature with no server backing; the card is hidden by CSS.
        onActivateAudiencePoll: () => {},
      });
      contestantStageRef.current = stage;
      mount.appendChild(stage.el);
      return () => {
        stage.dispose();
        stage.el.remove();
        contestantStageRef.current = null;
      };
    }

    const stage = new QuizSpectatorStage({
      // Reactions/gifts/comments/poll are served by TRC's own rails; those studio panels are hidden.
      onReaction: () => {},
      onGiftRequest: () => {},
      onPostComment: () => {},
      onCastPollVote: () => {},
    });
    spectatorStageRef.current = stage;
    mount.appendChild(stage.el);
    return () => {
      stage.dispose();
      stage.el.remove();
      spectatorStageRef.current = null;
    };
  }, [role]);

  // Push the latest adapted data into the stage.
  useEffect(() => {
    if (role === "contestant" && contestantData && contestantStageRef.current) {
      contestantStageRef.current.update({
        data: contestantData,
        lowData,
        muted,
        reducedMotion,
        onBuzz: () => {},
        onSelectOption: () => {},
        onActivateAudiencePoll: () => {},
      });
    } else if (role === "spectator" && spectatorData && spectatorStageRef.current) {
      spectatorStageRef.current.update({
        data: spectatorData,
        lowData,
        muted,
        reducedMotion,
        onReaction: () => {},
        onGiftRequest: () => {},
        onPostComment: () => {},
        onCastPollVote: () => {},
      });
    }
  }, [role, contestantData, spectatorData, lowData, muted, reducedMotion]);

  // 3D studio backdrop: lazy (three.js) and skipped entirely in low-data mode.
  useEffect(() => {
    if (lowData) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cancelled = false;
    let ro: ResizeObserver | null = null;
    void import("@/games/trc-arena-quiz-show/stage3d/StudioBackdrop3D")
      .then(({ StudioBackdrop3D }) => {
        if (cancelled) return;
        try {
          const backdrop = new StudioBackdrop3D(canvas);
          backdropRef.current = backdrop;
          backdrop.setSettings(false, reducedMotion);
          if (typeof ResizeObserver !== "undefined" && canvas.parentElement) {
            ro = new ResizeObserver(() => backdrop.resize());
            ro.observe(canvas.parentElement);
          }
        } catch {
          backdropRef.current = null; // WebGL unavailable: the raster backdrop still shows.
        }
      })
      .catch(() => {
        backdropRef.current = null;
      });
    return () => {
      cancelled = true;
      ro?.disconnect();
      backdropRef.current?.dispose();
      backdropRef.current = null;
    };
    // reducedMotion is applied by the settings effect below; avoid re-creating WebGL on toggle.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lowData]);

  useEffect(() => {
    backdropRef.current?.setSettings(lowData, reducedMotion);
    backdropRef.current?.setViewMode(role);
  }, [role, lowData, reducedMotion]);

  // Stage FX + audio cues driven by server phase changes (never by client guesses).
  const lastPhase = useRef(view.phase);
  const lastBuzzer = useRef(view.activeBuzzerUserId);
  useEffect(() => {
    if (view.activeBuzzerUserId && view.activeBuzzerUserId !== lastBuzzer.current) {
      backdropRef.current?.triggerFx({ type: "BUZZ" });
      soundRef.current?.playBuzzerSurge();
    }
    lastBuzzer.current = view.activeBuzzerUserId;

    if (view.phase !== lastPhase.current) {
      if (view.phase === "round_reveal") {
        backdropRef.current?.triggerFx({ type: "REVEAL" });
        const correct = view.currentQuestion?.correctIndex;
        const mine = submittedOption;
        if (mine && correct !== undefined && optionIdFromIndex(correct) === mine) {
          backdropRef.current?.triggerFx({ type: "CORRECT" });
          soundRef.current?.playCorrectReveal();
        } else if (mine) {
          backdropRef.current?.triggerFx({ type: "INCORRECT" });
          soundRef.current?.playIncorrectReveal();
        }
      }
      lastPhase.current = view.phase;
    }
  }, [view, submittedOption]);

  return (
    <div
      className="trc-quiz-show"
      data-testid="quiz-show-studio-host"
      data-phase={view.phase}
      data-role={role}
    >
      <div
        className={`${lowData ? "low-data-mode" : ""} ${reducedMotion ? "reduced-motion-mode" : ""}`.trim()}
      >
        <div className="studio-bg-layer" aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className="studio-bg-photo" src="/quiz-show/studio_backdrop.webp" alt="" />
          {lowData ? null : <canvas id="studio-canvas" ref={canvasRef} />}
          <div className="studio-vignette" />
          <div className="studio-scanlines" />
          <div className="studio-tv-frame">
            <span className="tv-corner tv-corner--tl" />
            <span className="tv-corner tv-corner--tr" />
            <span className="tv-corner tv-corner--bl" />
            <span className="tv-corner tv-corner--br" />
          </div>
        </div>
        <div className="trc-quiz-show__content" ref={mountRef} />
      </div>
    </div>
  );
}
