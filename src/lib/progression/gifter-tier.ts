export interface GifterTierRule {
  tier: number;
  badgeName: string;
  minSpendTrc: number;
  description: string;
}

export const DEFAULT_GIFTER_TIER_RULES: ReadonlyArray<GifterTierRule> = [
  { tier: 0, badgeName: "No badge yet", minSpendTrc: 0, description: "Not yet qualified" },
  { tier: 1, badgeName: "Supporter", minSpendTrc: 250, description: "250+ TRC eligible gifts" },
  { tier: 2, badgeName: "Generous Heart", minSpendTrc: 1000, description: "1,000+ TRC eligible gifts" },
  { tier: 3, badgeName: "Big Gifter", minSpendTrc: 3000, description: "3,000+ TRC eligible gifts" },
  { tier: 4, badgeName: "VIP Supporter", minSpendTrc: 10000, description: "10,000+ TRC eligible gifts" },
  { tier: 5, badgeName: "Elite Gifter", minSpendTrc: 30000, description: "30,000+ TRC eligible gifts" },
  { tier: 6, badgeName: "Legend Gifter", minSpendTrc: 100000, description: "100,000+ TRC eligible gifts" },
];

export type EligibleGifterSpendKind =
  | "appreciation_item"
  | "sticker_pack_gift"
  | "coin_tip"
  | "personal_sticker_purchase"
  | "dm_unlock"
  | "p2p_transfer";

export function isEligibleGifterSpend(input: {
  kind: EligibleGifterSpendKind;
  senderUserId: string;
  recipientUserId: string | null;
  status: "completed" | "failed" | "refunded" | "reversed";
}): boolean {
  if (input.status !== "completed") return false;
  if (!input.recipientUserId || input.senderUserId === input.recipientUserId) return false;
  return (
    input.kind === "appreciation_item" ||
    input.kind === "sticker_pack_gift" ||
    input.kind === "coin_tip"
  );
}

export function resolveGifterTier(
  cumulativeEligibleSpendTrc: number,
  rules: ReadonlyArray<GifterTierRule> = DEFAULT_GIFTER_TIER_RULES,
): GifterTierRule {
  const safeSpend = Math.max(0, Number.isFinite(cumulativeEligibleSpendTrc) ? cumulativeEligibleSpendTrc : 0);
  const sorted = [...rules].sort((a, b) => b.tier - a.tier);
  for (const rule of sorted) {
    if (safeSpend >= rule.minSpendTrc) {
      return rule;
    }
  }
  return sorted[sorted.length - 1] ?? DEFAULT_GIFTER_TIER_RULES[0];
}
