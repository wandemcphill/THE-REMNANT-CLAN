export type FollowRow = {
  follower_user_id: string;
  target_type: string;
  target_id: string;
};

export function followersOf(follows: FollowRow[], targetId: string, targetType?: string): string[] {
  return [
    ...new Set(
      follows
        .filter((row) => row.target_id === targetId && (!targetType || row.target_type === targetType))
        .map((row) => row.follower_user_id)
    ),
  ];
}

export function idempotencyKey(eventType: string, channel: string, userId: string, contextId: string): string {
  return `${eventType}:${contextId}:${channel}:${userId}`;
}

export const TEMPLATE_KEYS = {
  voting_open: "trc_voting_open",
  voting_closing: "trc_voting_closing",
  round_results: "trc_round_results",
  raffle_result: "trc_raffle_result",
  host_live: "trc_host_live",
  affiliate_live: "trc_affiliate_live",
  session_reminder: "trc_session_reminder",
  sponsor_offer: "trc_sponsor_offer",
} as const;
