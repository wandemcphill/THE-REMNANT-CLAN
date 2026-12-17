"use client";

import { useMemo, useState } from "react";
import {
  ChaseContestantStage,
  ChaseSpectatorStage,
  type ChaseContestantAction,
} from "@/games/trc-arena-chase";
import "@/games/trc-arena-chase/chase.css";
import {
  adaptProjectedChaseToStudio,
  isContestantStageData,
} from "@/lib/games/chase-studio-adapter";
import type { ChaseStageProps } from "@/components/games/ChaseStage";

export type ChaseStudioHostProps = ChaseStageProps;

/**
 * Host bridge: Arena `ProjectedChaseView` → studio contestant/spectator stages.
 * Server scoring stays in `src/lib/games/chase.ts`; this is presentation only.
 */
export function ChaseStudioHost({
  view,
  mode,
  viewerUserId,
  playerNames = {},
  profilesById = {},
  secondsLeft = null,
  actionBusy = false,
  onSubmitHotSeat,
  onSubmitChaser,
  onAdvanceTurn,
  reactionSlot,
  postMatchSlot,
}: ChaseStudioHostProps) {
  const isLowData = mode === "low_data";
  const reducedMotion = mode === "low_data";

  const isViewerParticipant = Boolean(
    viewerUserId && view.activePlayerIds.includes(viewerUserId),
  );
  const asSpectator = !isViewerParticipant;

  const studioProfiles = useMemo(() => {
    const out: Record<
      string,
      {
        id: string;
        username: string;
        display_name: string;
        avatar_url?: string | null;
      }
    > = {};
    for (const [id, profile] of Object.entries(profilesById)) {
      out[id] = {
        id: profile.id,
        username: profile.username,
        display_name: profile.display_name,
        avatar_url: profile.avatar_url,
      };
    }
    return out;
  }, [profilesById]);

  const data = useMemo(
    () =>
      adaptProjectedChaseToStudio({
        view,
        viewerUserId,
        asSpectator,
        playerNames,
        profilesById: studioProfiles,
        secondsLeft,
      }),
    [
      view,
      viewerUserId,
      asSpectator,
      playerNames,
      studioProfiles,
      secondsLeft,
    ],
  );

  const [draftOptionId, setDraftOptionId] = useState<string | null>(null);

  const hotSeatId = view.activeTurn?.hotSeatUserId ?? null;
  const isViewerHotSeat = Boolean(viewerUserId && hotSeatId === viewerUserId);
  const isViewerChaser = Boolean(
    isViewerParticipant && hotSeatId && viewerUserId !== hotSeatId,
  );

  const handleContestantAction = (action: ChaseContestantAction) => {
    if (actionBusy) return;
    if (action.type === "SELECT_OFFER") return;

    if (action.type === "SELECT_DECISION") {
      setDraftOptionId(action.optionId);
      // Arena submits on lock; keep draft local until lock.
      return;
    }

    if (action.type === "LOCK_PLAYER_SELECTION") {
      const optionId =
        draftOptionId ??
        (isContestantStageData(data)
          ? data.playerPrivateSelection?.optionId
          : undefined);
      if (!optionId) return;

      if (view.phase === "hot_seat_turn" && isViewerHotSeat && onSubmitHotSeat) {
        onSubmitHotSeat(optionId);
        setDraftOptionId(null);
        return;
      }
      if (view.phase === "chasers_turn" && isViewerChaser && onSubmitChaser) {
        onSubmitChaser(optionId);
        setDraftOptionId(null);
      }
    }
  };

  const contestantData = isContestantStageData(data)
    ? {
        ...data,
        playerPrivateSelection:
          draftOptionId && data.selectionOptions.length > 0
            ? {
                optionId: draftOptionId,
                code:
                  data.selectionOptions.find((o) => o.id === draftOptionId)
                    ?.code ?? "?",
                label:
                  data.selectionOptions.find((o) => o.id === draftOptionId)
                    ?.label ?? draftOptionId,
                lockedAtLabel:
                  data.playerLockStatus === "LOCKED_IN" ? "Locked" : "Draft",
              }
            : data.playerPrivateSelection,
      }
    : null;

  return (
    <div
      className={`trc-arena-chase space-y-3 ${isLowData ? "low-data-mode" : ""} ${
        reducedMotion ? "reduced-motion" : ""
      }`}
      data-testid="chase-studio-host"
      data-phase={view.phase}
    >
      {asSpectator || !contestantData ? (
        <ChaseSpectatorStage
          data={
            asSpectator && data.contractType === "SPECTATOR_SAFE_PUBLIC"
              ? data
              : (adaptProjectedChaseToStudio({
                  view,
                  viewerUserId,
                  asSpectator: true,
                  playerNames,
                  profilesById: studioProfiles,
                  secondsLeft,
                }) as Extract<
                  ReturnType<typeof adaptProjectedChaseToStudio>,
                  { contractType: "SPECTATOR_SAFE_PUBLIC" }
                >)
          }
          lowData={isLowData}
          muted={false}
          reducedMotion={reducedMotion}
        />
      ) : (
        <ChaseContestantStage
          data={contestantData}
          lowData={isLowData}
          muted={false}
          reducedMotion={reducedMotion}
          onChaseAction={handleContestantAction}
        />
      )}

      {view.phase === "question_revealed" && onAdvanceTurn ? (
        <div className="flex justify-end px-1">
          <button
            type="button"
            disabled={actionBusy}
            onClick={() => onAdvanceTurn()}
            className="rounded-lg border border-[#F5C542]/70 bg-[#F5C542]/15 px-4 py-2 font-display text-sm font-bold uppercase tracking-wider text-[#F5C542] disabled:opacity-50"
          >
            Advance Turn
          </button>
        </div>
      ) : null}

      {reactionSlot ? <div className="px-1">{reactionSlot}</div> : null}
      {postMatchSlot ? <div className="px-1">{postMatchSlot}</div> : null}
    </div>
  );
}



