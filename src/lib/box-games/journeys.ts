/**
 * Box Games / battles journey contracts (not Arena).
 * Mirrors RPC gates in trc_box_submit_entry, trc_box_cast_vote,
 * trc_box_open_voting, and trc_box_crown_winner without touching a live DB.
 */
import {
  assertHostPageType,
  type BoxHostPageType,
  type BoxIntroMode,
  validateContestantIntro,
} from "@/lib/box-games/rules";
import { PRODUCT_TERMS } from "@/lib/product-terminology";
import type { ClanRole } from "@/types/database";

export type BoxEventStatus = "open" | "live" | "voting" | "completed";
export type BoxApplicationStatus =
  | "pending"
  | "approved"
  | "finalist"
  | "winner"
  | "rejected";

export type BoxJourneyOk<T extends string = string> = {
  ok: true;
  outcome: T;
};
export type BoxJourneyDenied = {
  ok: false;
  error: string;
};

export const BOX_ENTRY_OPEN_STATUSES: ReadonlyArray<BoxEventStatus> = [
  "open",
  "live",
];

export const BOX_VOTE_OPEN_STATUSES: ReadonlyArray<BoxEventStatus> = [
  "open",
  "live",
  "voting",
];

export const BOX_VOTE_ELIGIBLE_STATUSES: ReadonlyArray<BoxApplicationStatus> = [
  "approved",
  "finalist",
  "winner",
];

/** Product surface for this module — never Arena engines / buzz games. */
export const BOX_GAMES_PRODUCT = {
  label: PRODUCT_TERMS.boxGames,
  hostKinds: ["main", "affiliate", "gifter", "sponsor"] as const satisfies ReadonlyArray<BoxHostPageType>,
  notArena: true,
  affiliateTerm: PRODUCT_TERMS.affiliates,
} as const;

export function isBoxEntryOpen(status: BoxEventStatus): boolean {
  return (BOX_ENTRY_OPEN_STATUSES as ReadonlyArray<string>).includes(status);
}

export function isBoxVotingOpen(
  status: BoxEventStatus,
  votingClosesAt?: string | null,
  now = new Date()
): boolean {
  if (!(BOX_VOTE_OPEN_STATUSES as ReadonlyArray<string>).includes(status)) {
    return false;
  }
  if (votingClosesAt && new Date(votingClosesAt).getTime() <= now.getTime()) {
    return false;
  }
  return true;
}

export function isContestantVoteEligible(
  status: BoxApplicationStatus
): boolean {
  return (BOX_VOTE_ELIGIBLE_STATUSES as ReadonlyArray<string>).includes(status);
}

/**
 * Clan-hosted Box Games: Mumcy Imisi / Chief Moderators (SQL private.is_admin).
 * Affiliate-hosted: affiliate staff. Gifter/sponsor: own operators.
 * Ordinary moderators manage roster only — not open-voting / crown.
 */
export function canManageBoxGameEvent(input: {
  role?: ClanRole | null;
  hostPageType?: BoxHostPageType | null;
  isAffiliateStaff?: boolean;
  isGifterHost?: boolean;
  isSponsorOperator?: boolean;
}): boolean {
  const host = input.hostPageType ?? "main";
  assertHostPageType(host);

  if (input.role === "mumcy_imisi" || input.role === "chief_moderator") {
    return true;
  }

  if (host === "affiliate") {
    return Boolean(input.isAffiliateStaff);
  }
  if (host === "gifter") {
    return Boolean(input.isGifterHost);
  }
  if (host === "sponsor") {
    return Boolean(input.isSponsorOperator);
  }

  // Clan-hosted main: moderator / member / partner cannot manage.
  return false;
}

export function evaluateBoxEntrySubmission(input: {
  authenticated: boolean;
  eventFound: boolean;
  eventStatus: BoxEventStatus;
  introMode: BoxIntroMode;
  introText?: string | null;
  introPhotoUrl?: string | null;
  introVideoUrl?: string | null;
  introVideoDurationSeconds?: number | null;
  mediaVerificationId?: string | null;
  existingApplicationStatus?: BoxApplicationStatus | null;
}): BoxJourneyOk<"entered" | "updated_pending"> | BoxJourneyDenied {
  if (!input.authenticated) {
    return { ok: false, error: "authentication required" };
  }
  if (!input.eventFound) {
    return { ok: false, error: "event not found" };
  }
  if (!isBoxEntryOpen(input.eventStatus)) {
    return { ok: false, error: "entries are closed" };
  }

  if (input.introMode === "video" && !input.mediaVerificationId) {
    return {
      ok: false,
      error: "media verification required for video introduction",
    };
  }

  const intro = validateContestantIntro({
    introMode: input.introMode,
    introText: input.introText,
    introPhotoUrl: input.introPhotoUrl,
    introVideoUrl: input.introVideoUrl,
    introVideoDurationSeconds: input.introVideoDurationSeconds,
  });
  if (!intro.ok) {
    return intro;
  }

  if (
    input.existingApplicationStatus &&
    input.existingApplicationStatus !== "pending"
  ) {
    return {
      ok: false,
      error: "entry not updatable (not pending) or conflict",
    };
  }

  return {
    ok: true,
    outcome: input.existingApplicationStatus === "pending" ? "updated_pending" : "entered",
  };
}

export function evaluateBoxVote(input: {
  authenticated: boolean;
  eventFound: boolean;
  eventStatus: BoxEventStatus;
  votingClosesAt?: string | null;
  applicationFound: boolean;
  applicationStatus: BoxApplicationStatus;
  priorVoteApplicationId?: string | null;
  targetApplicationId: string;
  now?: Date;
}):
  | BoxJourneyOk<"voted" | "idempotent">
  | BoxJourneyDenied {
  if (!input.authenticated) {
    return { ok: false, error: "authentication required" };
  }
  if (!input.eventFound) {
    return { ok: false, error: "event not found" };
  }
  if (
    !isBoxVotingOpen(input.eventStatus, input.votingClosesAt, input.now ?? new Date())
  ) {
    return { ok: false, error: "voting is closed for this event" };
  }
  if (!input.applicationFound) {
    return { ok: false, error: "contestant entry not found" };
  }
  if (!isContestantVoteEligible(input.applicationStatus)) {
    return { ok: false, error: "contestant is not eligible for votes" };
  }

  if (input.priorVoteApplicationId) {
    if (input.priorVoteApplicationId === input.targetApplicationId) {
      return { ok: true, outcome: "idempotent" };
    }
    return { ok: false, error: "already voted in this Box Game" };
  }

  return { ok: true, outcome: "voted" };
}

export function evaluateBoxOpenVoting(input: {
  authenticated: boolean;
  eventFound: boolean;
  eventStatus: BoxEventStatus;
  canManage: boolean;
}): BoxJourneyOk<"voting"> | BoxJourneyDenied {
  if (!input.authenticated) {
    return { ok: false, error: "authentication required" };
  }
  if (!input.eventFound) {
    return { ok: false, error: "box event not found" };
  }
  if (!input.canManage) {
    return {
      ok: false,
      error: "not authorised to open voting for this Box Game",
    };
  }
  if (input.eventStatus === "completed") {
    return { ok: false, error: "completed Box Game cannot reopen voting" };
  }
  return { ok: true, outcome: "voting" };
}

export function formatBoxWinnerName(input: {
  tiktokHandle: string;
  representingGroup?: string | null;
}): string {
  const group = (input.representingGroup || "").trim();
  if (group) {
    return `${input.tiktokHandle} (${group})`;
  }
  return input.tiktokHandle;
}

export function evaluateBoxCrownWinner(input: {
  authenticated: boolean;
  applicationFound: boolean;
  canManage: boolean;
  tiktokHandle: string;
  representingGroup?: string | null;
}):
  | (BoxJourneyOk<"crowned"> & { winnerName: string; eventStatus: "completed" })
  | BoxJourneyDenied {
  if (!input.authenticated) {
    return { ok: false, error: "authentication required" };
  }
  if (!input.applicationFound) {
    return { ok: false, error: "contestant entry not found" };
  }
  if (!input.canManage) {
    return {
      ok: false,
      error: "not authorised to crown a winner for this Box Game",
    };
  }

  const winnerName = formatBoxWinnerName({
    tiktokHandle: input.tiktokHandle,
    representingGroup: input.representingGroup,
  });

  return {
    ok: true,
    outcome: "crowned",
    winnerName,
    eventStatus: "completed",
  };
}

export function boxEntrySuccessMessage(): string {
  return "Your Box Game entry was submitted.";
}

export function boxCrownSuccessMessage(input: {
  tiktokHandle: string;
  eventTitle: string;
}): string {
  return `${input.tiktokHandle} is the champion of ${input.eventTitle}.`;
}
