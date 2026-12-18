import { safeNextPath } from "@/lib/presentation";
import { getSiteUrl } from "@/lib/seo";

export const PRESET_DARING_MESSAGES: ReadonlyArray<string> = [
  "You think you can beat me at Chase? Come and prove it.",
  "I have been watching how you answer questions. Let's see whether you can read me.",
  "No excuses this time. Challenge accepted?",
  "You are too confident. Come and defend your record.",
  "I do not think you can beat my score. Prove me wrong.",
];

export const CHALLENGE_GAME_CONFIG: Record<
  string,
  {
    label: string;
    modes: Array<{ id: string; label: string; maxPlayers: number }>;
  }
> = {
  chase: {
    label: "CHASE",
    modes: [
      { id: "chase_2p", label: "2-Player Final", maxPlayers: 2 },
      { id: "chase_3p", label: "3-Player Knockout", maxPlayers: 3 },
      { id: "chase_4p", label: "4-Player Grand Chase", maxPlayers: 4 },
    ],
  },
  quiz_arena: {
    label: "Naija Quiz Arena",
    modes: [
      { id: "duel_1v1", label: "1v1 Duel", maxPlayers: 2 },
      { id: "three_player", label: "3-Player Clash", maxPlayers: 3 },
    ],
  },
  penalty_clash: {
    label: "Penalty Clash",
    modes: [
      { id: "penalty_1v1", label: "1v1 5-Kick Shootout", maxPlayers: 2 },
    ],
  },
  drop_zone: {
    label: "Drop Zone",
    modes: [
      { id: "drop_zone_1v1", label: "1v1 Shared Coin Pusher", maxPlayers: 2 },
    ],
  },
};

export function generateChallengeToken(): string {
  // 144-bit URL-safe opaque token; contains zero user IDs or auth secrets
  // Web Crypto keeps this module importable from client components (no `node:crypto`).
  const bytes = new Uint8Array(18);
  globalThis.crypto.getRandomValues(bytes);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function buildChallengePath(token: string): string {
  return `/challenge/${encodeURIComponent(token.trim())}`;
}

export function buildChallengeShareUrl(token: string, origin?: string): string {
  const base = (origin || getSiteUrl()).replace(/\/+$/, "");
  return `${base}${buildChallengePath(token)}`;
}

/**
 * Validates challenge auth return path strictly via canonical safeNextPath
 * so arbitrary external redirects are never accepted.
 */
export function buildChallengeAuthUrl(
  token: string,
  mode: "login" | "register",
): string {
  const safeDest = safeNextPath(buildChallengePath(token)) ?? "/chase";
  return `/auth?mode=${mode}&next=${encodeURIComponent(safeDest)}`;
}
