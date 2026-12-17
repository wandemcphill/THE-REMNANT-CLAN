import {
  dedupeAndOrderEvents,
  type ArenaEventEnvelope,
  type SeqGapRange,
} from "@/lib/arena/events";
import type {
  ProjectedMatchState,
  SpectatorViewMode,
} from "@/lib/arena/projection";
import type { DiceRaceState } from "@/lib/games/dice-race";
import type { CoinPusherMatchState } from "@/lib/games/coin-pusher/match";
import type { ProjectedGameShowView } from "@/lib/games/game-show";
import type { RollAndDropState } from "@/lib/games/roll-and-drop";
import {
  canAdvertisePrizePool,
  isAdPlacementAllowed,
  type AnyUiSurface,
  type PrizeFundingRecord,
} from "@/lib/monetization/prize-funding";

export type SpectatorStagePayload =
  | {
      gameType: "quiz_arena";
      projection: ProjectedMatchState;
    }
  | {
      gameType: "quiz_game_show";
      projection: ProjectedMatchState;
      view: ProjectedGameShowView;
    }
  | {
      gameType: "penalty_clash";
      projection: ProjectedMatchState;
    }
  | {
      gameType: "dice_race";
      projection: ProjectedMatchState;
      state: DiceRaceState;
      lastRollSummary?: { playerId: string; roll: number; note?: string } | null;
    }
  | {
      gameType: "drop_zone";
      projection: ProjectedMatchState;
      state: CoinPusherMatchState;
    }
  | {
      gameType: "roll_and_drop";
      projection: ProjectedMatchState;
      state: RollAndDropState;
    }
  | {
      gameType: "chase";
      projection: ProjectedMatchState;
    }
  | {
      gameType: "dice_race" | "drop_zone" | "roll_and_drop" | "quiz_game_show" | "box_battle" | "property_tycoon";
      projection: ProjectedMatchState;
      board: "projection_only";
    };

export interface SponsorBreakCard {
  sponsorName: string;
  tier: "principal" | "supporting";
  headline: string;
  ctaHref?: string;
}

export interface DerivedSpectatorShellState {
  orderedEvents: ArenaEventEnvelope[];
  highestSeq: number;
  missingSeqRanges: SeqGapRange[];
  requiresResync: boolean;
  canShowSponsorSlot: boolean;
  canShowGuaranteedPrizeBadge: boolean;
  allowVisualEffects: boolean;
}

/**
 * Pure helper computing reconnect gap detection, legal sponsor/ad placement (Section 6.G),
 * truthful prize-pool badge gating, and low-data animation budget for `LiveArenaSpectatorShell`.
 */
export function deriveSpectatorShellState(input: {
  stage: SpectatorStagePayload;
  events: readonly ArenaEventEnvelope[];
  lastAckSeq: number;
  mode: SpectatorViewMode;
  adSurface: AnyUiSurface;
  sponsorBanner?: SponsorBreakCard | null;
  prizeFunding?: PrizeFundingRecord | null;
  effectsOptIn: boolean;
}): DerivedSpectatorShellState {
  const ordered = dedupeAndOrderEvents(input.events, input.lastAckSeq);

  // Never show sponsor creatives while an active hidden pick or unanswered live question is open.
  const hasUnrevealedQuestion = Boolean(
    (input.stage.projection.activeQuestion &&
      !input.stage.projection.activeQuestion.answerRevealed) ||
      (input.stage.gameType === "chase" &&
        input.stage.projection.chaseView &&
        (input.stage.projection.chaseView.phase === "hot_seat_turn" ||
          input.stage.projection.chaseView.phase === "chasers_turn"))
  );
  const hasHiddenPenaltyPick = Boolean(
    input.stage.gameType === "penalty_clash" &&
      input.stage.projection.penaltyRound &&
      !input.stage.projection.penaltyRound.revealed
  );

  const canShowSponsorSlot =
    Boolean(input.sponsorBanner) &&
    isAdPlacementAllowed(input.adSurface) &&
    !hasUnrevealedQuestion &&
    !hasHiddenPenaltyPick &&
    !input.stage.projection.broadcastPending;

  const canShowGuaranteedPrizeBadge = Boolean(
    input.prizeFunding && canAdvertisePrizePool(input.prizeFunding)
  );

  return {
    orderedEvents: ordered.events,
    highestSeq: ordered.highestSeq,
    missingSeqRanges: ordered.missingSeqRanges,
    requiresResync: ordered.missingSeqRanges.length > 0,
    canShowSponsorSlot,
    canShowGuaranteedPrizeBadge,
    allowVisualEffects: input.mode === "full_broadcast" && input.effectsOptIn,
  };
}
