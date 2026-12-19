export const TRC_FOLLOW_TARGET_TYPES = [
  "platform",
  "affiliate",
  "gifter",
  "sponsor",
  "member",
  "boxer",
] as const;

export type TrcFollowTargetType = (typeof TRC_FOLLOW_TARGET_TYPES)[number];

export interface TrcPageFollow {
  id: string;
  follower_user_id: string;
  target_type: TrcFollowTargetType;
  target_id: string;
  is_mandatory: boolean;
  created_at: string;
}

export interface TrcFollowActionResult {
  id?: string;
  target_type: TrcFollowTargetType;
  target_id: string;
  is_mandatory?: boolean;
  created?: boolean;
  removed?: boolean;
}

/** UI copy: Follow for communities/people, Subscribe for business/sponsor pages. */
export function followActionLabel(targetType: TrcFollowTargetType): "Follow" | "Subscribe" {
  return targetType === "sponsor" ? "Subscribe" : "Follow";
}

export function unfollowActionLabel(targetType: TrcFollowTargetType): "Unfollow" | "Unsubscribe" {
  return targetType === "sponsor" ? "Unsubscribe" : "Unfollow";
}

export const OFFICIAL_PLATFORM_DISPLAY_NAME = "MUMCY IMISI" as const;
