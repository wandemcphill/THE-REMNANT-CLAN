/**
 * Broadcast wheel presentation for settled raffle draws.
 *
 * The wheel is presentation only: the official winner, rank and payout come from the server
 * (`trc_raffle_results`). The landing slice is derived from the same server identifiers as the v1
 * broadcast-outcome DTO (`derivePresentationWinnerIndex`), never from RNG.
 *
 * The v1 DTO defaults to 12 slots; the studio wheel has 24. FNV-1a mod 24 and mod 12 agree on the
 * residue (24 is a multiple of 12), so `wheelIndex % 12 === dtoWinnerIndex` always holds.
 */

import { formatTrcCoin } from "@/lib/finance/money";
import { derivePresentationWinnerIndex } from "@/lib/finance/raffle-v1-api";
import type { SpinOptions, WinnerMetadata } from "@/lib/broadcast-wheel/types";

export const BROADCAST_WHEEL_SLICE_COUNT = 24;

export interface OfficialWheelWinnerInput {
  draw_id: string;
  rank: number;
  winner_user_id: string;
  winner_label?: string | null;
  payout_amount: number | string;
}

export interface OfficialWheelDrawInput {
  id: string;
  seed_commit?: string | null;
  seed_reveal?: string | null;
}

/** Same identifier string as `toV1BroadcastOutcomeDto` so the app and any v1 client agree. */
export function officialWheelPresentationSeed(winner: OfficialWheelWinnerInput): string {
  return `${winner.draw_id}:${winner.winner_user_id}:${winner.rank}`;
}

export function officialWheelSliceIndex(winner: OfficialWheelWinnerInput): number {
  return derivePresentationWinnerIndex(
    officialWheelPresentationSeed(winner),
    BROADCAST_WHEEL_SLICE_COUNT,
  );
}

function shortDigest(v: string | null | undefined): string {
  if (!v) return "Pending";
  return v.length > 16 ? `${v.slice(0, 8)}…${v.slice(-6)}` : v;
}

export function officialWheelWinnerMetadata(
  draw: OfficialWheelDrawInput,
  winner: OfficialWheelWinnerInput,
): WinnerMetadata {
  const name = winner.winner_label?.trim() || winner.winner_user_id.slice(0, 8);
  return {
    name,
    subtitle: `Rank #${winner.rank} · Verified commit-reveal draw`,
    avatarText: name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0]?.toUpperCase() ?? "")
      .join(""),
    details: [
      { label: "Rank", value: `#${winner.rank}` },
      { label: "Prize", value: `${formatTrcCoin(winner.payout_amount)} TRC` },
      { label: "Seed commit", value: shortDigest(draw.seed_commit) },
      { label: "Seed reveal", value: shortDigest(draw.seed_reveal) },
    ],
  };
}

/** Everything the wheel needs to present the (already settled) primary winner. */
export function buildOfficialWheelSpin(
  draw: OfficialWheelDrawInput,
  winners: readonly OfficialWheelWinnerInput[],
): { index: number; options: SpinOptions } | null {
  const primary = [...winners].sort((a, b) => a.rank - b.rank)[0];
  if (!primary) return null;
  return {
    index: officialWheelSliceIndex(primary),
    options: {
      mode: "official",
      winner: officialWheelWinnerMetadata(draw, primary),
      rotations: 7,
      durationSeconds: 6.4,
      sliceOffsetRatio: 0,
    },
  };
}
