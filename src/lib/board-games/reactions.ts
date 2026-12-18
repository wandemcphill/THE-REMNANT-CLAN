export interface QuickReactionOption {
  emoji: string;
  label: string;
}

export const QUICK_REACTION_EMOJIS: ReadonlyArray<QuickReactionOption> = [
  { emoji: "👏", label: "Applause" },
  { emoji: "🔥", label: "Fire play" },
  { emoji: "🧠", label: "Smart move" },
  { emoji: "🎯", label: "Bullseye" },
  { emoji: "👑", label: "Royal move" },
  { emoji: "🤝", label: "Good game" },
];

export const TABLE_STICKER_PRESETS: ReadonlyArray<{ id: string; emoji: string; label: string }> = [
  { id: "gg", emoji: "🏆", label: "Clean Game!" },
  { id: "crown", emoji: "👑", label: "Crown That!" },
  { id: "fire", emoji: "🔥", label: "Pure Heat!" },
  { id: "brain", emoji: "🧠", label: "Grandmaster" },
  { id: "salute", emoji: "🫡", label: "Respect" },
  { id: "cheers", emoji: "🎉", label: "What a Move!" },
];

export interface FloatingReactionItem {
  id: string;
  emoji: string;
  senderName: string;
  senderRole: "player" | "spectator" | "system";
  lanePercent: number;
  driftPx: number;
  scale: number;
  durationMs: number;
  createdAt: number;
  expiresAt: number;
}

export const MAX_FLOATING_REACTIONS = 12;
export const REACTION_COOLDOWN_MS = 350;

const CANDIDATE_LANES = [18, 30, 42, 54, 66, 78];

export function canSendReaction(lastSentAt: number, now: number, cooldownMs: number = REACTION_COOLDOWN_MS): boolean {
  if (lastSentAt <= 0) return true;
  return now - lastSentAt >= cooldownMs;
}

export function pruneExpiredReactions(queue: ReadonlyArray<FloatingReactionItem>, now: number): FloatingReactionItem[] {
  return queue.filter((item) => item.expiresAt > now);
}

export function enqueueFloatingReaction(
  queue: ReadonlyArray<FloatingReactionItem>,
  input: {
    id?: string;
    emoji: string;
    senderName: string;
    senderRole?: "player" | "spectator" | "system";
  },
  now: number = Date.now(),
  rng: () => number = Math.random,
): { nextQueue: FloatingReactionItem[]; item: FloatingReactionItem } {
  const active = pruneExpiredReactions(queue, now);
  const recentLanes = active.slice(-4).map((r) => r.lanePercent);

  let bestLane = CANDIDATE_LANES[Math.floor(rng() * CANDIDATE_LANES.length)];
  let bestMinDist = -1;
  for (const lane of CANDIDATE_LANES) {
    const jittered = Math.max(14, Math.min(86, lane + Math.round((rng() * 2 - 1) * 4)));
    const minDist =
      recentLanes.length === 0 ? 100 : Math.min(...recentLanes.map((used) => Math.abs(used - jittered)));
    if (minDist > bestMinDist) {
      bestMinDist = minDist;
      bestLane = jittered;
    }
  }

  const durationMs = 1950 + Math.round(rng() * 400);
  const driftPx = Math.round((rng() * 2 - 1) * 24);
  const scale = Number((0.96 + rng() * 0.18).toFixed(2));

  const item: FloatingReactionItem = {
    id: input.id ?? `rx_${now}_${Math.floor(rng() * 1e6)}`,
    emoji: input.emoji,
    senderName: input.senderName,
    senderRole: input.senderRole ?? "player",
    lanePercent: bestLane,
    driftPx,
    scale,
    durationMs,
    createdAt: now,
    expiresAt: now + durationMs,
  };

  const nextQueue = [...active, item].slice(-MAX_FLOATING_REACTIONS);
  return { nextQueue, item };
}
