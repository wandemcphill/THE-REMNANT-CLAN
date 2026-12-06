import type { BoxHostPageType } from "@/lib/box-games/rules";
import type { TrcFollowTargetType } from "@/lib/follows/types";

/** Shared page context for reusable interaction components. */
export type TrcPageContextType = BoxHostPageType | "profile" | "box_entry" | "featured_entry";

export interface TrcPageContext {
  pageType: TrcPageContextType;
  pageId: string;
  /** Content being interacted with (post, entry, etc.). */
  contentType?: "post" | "box_application" | "profile" | "sponsor" | "gifter";
  contentId?: string;
}

export type TrcInteractionKind =
  | "like"
  | "comment"
  | "gift"
  | "vote"
  | "follow"
  | "share";

/** Non-financial actions must never invent ledger postings. */
export const NON_FINANCIAL_INTERACTIONS: TrcInteractionKind[] = [
  "like",
  "comment",
  "vote",
  "follow",
  "share",
];

export function followTargetFromPageContext(
  ctx: TrcPageContext
): { targetType: TrcFollowTargetType; targetId: string } | null {
  if (ctx.pageType === "main") return { targetType: "platform", targetId: ctx.pageId };
  if (ctx.pageType === "affiliate") return { targetType: "affiliate", targetId: ctx.pageId };
  if (ctx.pageType === "gifter") return { targetType: "gifter", targetId: ctx.pageId };
  if (ctx.pageType === "sponsor") return { targetType: "sponsor", targetId: ctx.pageId };
  if (ctx.pageType === "profile" || ctx.contentType === "profile") {
    return { targetType: "member", targetId: ctx.contentId || ctx.pageId };
  }
  return null;
}
