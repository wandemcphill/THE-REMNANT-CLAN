/**
 * Pure presentation helpers for the Paid Raffle Live Spotlight & Ceremony reveal.
 * Strictly read-only presentation — never influences or mutates server commit-reveal outcomes.
 */

export interface RaffleDrawCeremonyShape {
  id: string;
  weekday: number;
  status: string;
  sales_close_at: string | null;
  draw_at?: string | null;
  seed_commit?: string | null;
  seed_reveal?: string | null;
}

export interface RaffleCountdownResult {
  label: string;
  expired: boolean;
  totalSeconds: number;
}

export function formatLagosCountdown(
  targetIso: string | null | undefined,
  nowMs: number
): RaffleCountdownResult | null {
  if (!targetIso) return null;
  const targetMs = Date.parse(targetIso);
  if (!Number.isFinite(targetMs)) return null;

  const diffMs = targetMs - nowMs;
  if (diffMs <= 0) {
    return { label: "00m 00s", expired: true, totalSeconds: 0 };
  }

  const totalSeconds = Math.ceil(diffMs / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  const pad = (n: number) => String(n).padStart(2, "0");
  if (days > 0) {
    return {
      label: `${days}d ${pad(hours)}h ${pad(minutes)}m`,
      expired: false,
      totalSeconds,
    };
  }
  if (hours > 0) {
    return {
      label: `${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`,
      expired: false,
      totalSeconds,
    };
  }
  return {
    label: `${pad(minutes)}m ${pad(seconds)}s`,
    expired: false,
    totalSeconds,
  };
}

/**
 * Pick the headline draw for the broadcast spotlight card:
 * 1. Nearest upcoming or currently closing open/scheduled draw
 * 2. Otherwise most recently settled draw
 * 3. Otherwise first draw in the list
 */
export function resolveFeaturedRaffleDraw<T extends RaffleDrawCeremonyShape>(
  draws: ReadonlyArray<T>,
  nowMs: number
): T | null {
  if (draws.length === 0) return null;

  const active = draws
    .filter((d) => d.status === "open" || d.status === "scheduled" || d.status === "frozen")
    .sort((a, b) => {
      const aMs = a.draw_at ? Date.parse(a.draw_at) : Number.MAX_SAFE_INTEGER;
      const bMs = b.draw_at ? Date.parse(b.draw_at) : Number.MAX_SAFE_INTEGER;
      const aFuture = aMs >= nowMs ? 0 : 1;
      const bFuture = bMs >= nowMs ? 0 : 1;
      if (aFuture !== bFuture) return aFuture - bFuture;
      return aMs - bMs;
    });

  if (active.length > 0) return active[0];

  const settled = draws
    .filter((d) => d.status === "settled")
    .sort((a, b) => {
      const aMs = a.draw_at ? Date.parse(a.draw_at) : 0;
      const bMs = b.draw_at ? Date.parse(b.draw_at) : 0;
      return bMs - aMs;
    });

  return settled[0] ?? draws[0];
}

/**
 * Deterministic drum reel labels ending with the official server-settled winner.
 * Never fabricates fake entrant names — cycles neutral system labels + actual winners.
 */
export function buildCeremonyReelLabels(
  officialWinnerLabel: string,
  allWinnerLabels: ReadonlyArray<string>
): string[] {
  const pool = [
    ...allWinnerLabels.filter((l) => Boolean(l && l.trim())),
    "TICKET SNAPSHOT",
    "SHA-256 COMMIT",
    "SEED VERIFIED",
    "TICKET POOL",
  ];
  const frames: string[] = [];
  for (let i = 0; i < 14; i++) {
    frames.push(pool[i % pool.length]);
  }
  frames.push(officialWinnerLabel);
  return frames;
}
