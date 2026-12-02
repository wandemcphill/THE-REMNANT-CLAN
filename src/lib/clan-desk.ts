import type { CashoutStatus } from "@/types/database";
import { formatWat } from "@/lib/presentation";

export type MemberCashoutLabel = "pending" | "paid" | "rejected";

/** What a member should read. The amount stays the value stored by the server. */
export function memberCashoutLabel(status: CashoutStatus): MemberCashoutLabel {
  if (status === "paid") return "paid";
  if (status === "declined" || status === "cancelled") return "rejected";
  return "pending";
}

export function nextClanStep(input: {
  hasOpenBattle: boolean;
  hasGiveaway: boolean;
}): { label: string; href: string } {
  if (input.hasOpenBattle) {
    return { label: "Vote in the open battle", href: "/battles" };
  }
  if (input.hasGiveaway) {
    return { label: "Enter the open giveaway", href: "/giveaways" };
  }
  return { label: "Be there for the 8:00 PM WAT live", href: "/live" };
}

/** Plain sentence. No fairness claim, no seconds. */
export function winnerSentence(name: string, iso: string | null | undefined): string {
  const when = formatWat(iso);
  if (!when) return `${name} won.`;
  return `${name} won ${when}.`;
}

/** Integer vote total. The string never includes a seconds field. */
export function voteTotalLabel(total: number): string {
  const safe = Number.isFinite(total) ? Math.max(0, Math.trunc(total)) : 0;
  return `Vote total: ${safe.toLocaleString("en-GB")}`;
}
