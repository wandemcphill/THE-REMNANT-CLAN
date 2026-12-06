"use client";

import { FollowButton } from "@/components/follows/FollowButton";
import { GiftButton } from "@/components/gifts/GiftButton";
import { ShareButton } from "@/components/interactions/ShareButton";
import {
  followTargetFromPageContext,
  type TrcPageContext,
} from "@/lib/interactions/types";

/**
 * Shared interaction strip for main / affiliate / gifter / sponsor / entry pages.
 * Like & comment stay on FeedPostCard; vote stays event-bound via Box vote RPC.
 */
export function InteractionBar({
  context,
  signedIn,
  beneficiaryProfileId,
  beneficiaryLabel,
  shareUrl,
  shareTitle,
  boxEventId,
  boxApplicationId,
  canVote,
  onVote,
  hasVoted,
  programmeCode,
  showFollow = true,
  showGift = true,
}: {
  context: TrcPageContext;
  signedIn: boolean;
  beneficiaryProfileId?: string;
  beneficiaryLabel?: string;
  shareUrl: string;
  shareTitle?: string;
  boxEventId?: string;
  boxApplicationId?: string;
  canVote?: boolean;
  onVote?: () => void;
  hasVoted?: boolean;
  programmeCode?: string;
  showFollow?: boolean;
  showGift?: boolean;
}) {
  const followTarget = followTargetFromPageContext(context);

  return (
    <div className="flex flex-wrap items-center gap-2">
      {showFollow && followTarget ? (
        <FollowButton
          targetType={followTarget.targetType}
          targetId={followTarget.targetId}
          signedIn={signedIn}
          isMandatory={followTarget.targetType === "platform"}
          compact
        />
      ) : null}

      {showGift && beneficiaryProfileId ? (
        <GiftButton
          beneficiaryProfileId={beneficiaryProfileId}
          signedIn={signedIn}
          context={context}
          boxEventId={boxEventId}
          boxApplicationId={boxApplicationId}
          programmeCode={programmeCode}
          beneficiaryLabel={beneficiaryLabel}
        />
      ) : null}

      {canVote && onVote ? (
        <button
          type="button"
          disabled={hasVoted || !signedIn}
          onClick={onVote}
          className="rounded-full border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs font-semibold text-emerald-200 disabled:opacity-40"
        >
          {hasVoted ? "Voted" : "Vote"}
        </button>
      ) : null}

      <ShareButton
        url={shareUrl}
        title={shareTitle}
        context={context}
        signedIn={signedIn}
      />
    </div>
  );
}
