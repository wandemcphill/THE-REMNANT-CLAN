/**
 * Central Activity Registry for Connections Chat Play Launcher.
 * Built directly from TRC_GAMES_CATALOG, QUIZ_CATEGORIES, and QUIZ_PACK_CATALOG
 * so Connections never drifts from the main Games and Quizzes hubs.
 */
import { TRC_GAMES_CATALOG, type ProductAccent } from "@/lib/products/catalog";
import { QUIZ_CATEGORIES } from "@/games/trc-quiz-arena/data/categories";
import { QUIZ_PACK_CATALOG } from "@/lib/quiz-packs/catalog";

export type ConnectionsActivityCategory = "games" | "quizzes";

export interface ConnectionsActivityMode {
  id: string;
  label: string;
  maxPlayers: number;
}

export interface ConnectionsActivityItem {
  gameType: string;
  category: ConnectionsActivityCategory;
  groupLabel: string;
  label: string;
  description: string;
  mainHubRoute: string;
  accent: ProductAccent;
  assetImage?: string;
  entryType: "free";
  modes: readonly ConnectionsActivityMode[];
}

export interface SoloOnlyActivityNote {
  id: string;
  title: string;
  mainHubRoute: string;
  reason: string;
}

/** Genuinely solo-only experiences excluded from 2-player chat invitations. */
export const SOLO_ONLY_ACTIVITIES: readonly SoloOnlyActivityNote[] = [
  {
    id: "danfo",
    title: "TRC Danfo",
    mainHubRoute: "/danfo",
    reason: "Single-player Lagos bus career simulator with local progression.",
  },
  {
    id: "japa",
    title: "JAPA",
    mainHubRoute: "/japa",
    reason: "Single-player 18+ 3D living world simulation.",
  },
];

const GAME_MODES: Record<string, readonly ConnectionsActivityMode[]> = {
  scrabble: [
    { id: "standard_english", label: "Standard English 1v1", maxPlayers: 2 },
    { id: "nigerian_pack_scrabble", label: "Nigerian Word Pack 1v1", maxPlayers: 2 },
    { id: "tournament_challenge", label: "Tournament Rules 1v1", maxPlayers: 2 },
  ],
  checkers: [
    { id: "english_american", label: "8×8 English Checkers", maxPlayers: 2 },
    { id: "international_draughts", label: "10×10 International Draughts", maxPlayers: 2 },
  ],
  whot: [
    { id: "CLASSIC_WHOT_V1", label: "Classic Nigerian Whot 1v1", maxPlayers: 2 },
    { id: "TRC_LAGOS_BLITZ_V1", label: "Rapid Whot 1v1", maxPlayers: 2 },
  ],
  ludo: [
    { id: "classic_2p", label: "Classic Single-Die 1v1", maxPlayers: 2 },
    { id: "naija_2p", label: "Naija Two-Dice 1v1", maxPlayers: 2 },
  ],
  "property-tycoon": [
    { id: "friendly_2p", label: "Friendly 2-Player Board", maxPlayers: 2 },
  ],
  boxing: [
    { id: "pvp_duel", label: "1v1 Fight Room", maxPlayers: 2 },
  ],
  "penalty-clash": [
    { id: "penalty_1v1", label: "1v1 5-Kick Shootout", maxPlayers: 2 },
  ],
  "drop-zone": [
    { id: "drop_zone_1v1", label: "1v1 Shared Coin Pusher", maxPlayers: 2 },
  ],
};

const GAME_TYPE_ALIAS: Record<string, string> = {
  "property-tycoon": "property_tycoon",
  "penalty-clash": "penalty_clash",
  "drop-zone": "drop_zone",
};

export function getConnectionsActivityCatalog(): readonly ConnectionsActivityItem[] {
  const items: ConnectionsActivityItem[] = [];

  // 1. All multiplayer-capable games from TRC_GAMES_CATALOG
  for (const g of TRC_GAMES_CATALOG) {
    if (g.id === "danfo" || g.id === "japa" || g.id === "trc-quiz-arena") continue;
    const modes = GAME_MODES[g.id];
    if (!modes || modes.length === 0) continue;
    const gameType = GAME_TYPE_ALIAS[g.id] ?? g.id;
    items.push({
      gameType,
      category: "games",
      groupLabel: g.categoryLabel,
      label: g.title,
      description: g.subtitle,
      mainHubRoute: g.href,
      accent: g.accent,
      assetImage: g.assetImage,
      entryType: "free",
      modes,
    });
  }

  // 2. Competitive quiz game: Drop Zone.
  items.push({
    gameType: "drop_zone",
    category: "quizzes",
    groupLabel: "Competitive Quiz Game",
    label: "Drop Zone Quiz",
    description: "Answer questions to earn a coin push; a miss passes the same question to your opponent.",
    mainHubRoute: "/quizzes/drop-zone",
    accent: "gold",
    entryType: "free",
    modes: [{ id: "drop_zone_1v1", label: "Tipping Point Quiz 1v1", maxPlayers: 2 }],
  });

  // 3. Live multiplayer Quiz shows (CHASE, Naija Quiz Arena, Quiz Show Studio)
  items.push(
    {
      gameType: "chase",
      category: "quizzes",
      groupLabel: "Live Quiz Show",
      label: "CHASE",
      description: "2-Player Final head-to-head chase showdown",
      mainHubRoute: "/chase",
      accent: "coral",
      entryType: "free",
      modes: [{ id: "chase_2p", label: "2-Player Final", maxPlayers: 2 }],
    },
    {
      gameType: "quiz_arena",
      category: "quizzes",
      groupLabel: "Live Quiz Duel",
      label: "Naija Quiz Arena",
      description: "Fast 1v1 live trivia duel",
      mainHubRoute: "/arena",
      accent: "electric",
      entryType: "free",
      modes: [{ id: "duel_1v1", label: "1v1 Duel", maxPlayers: 2 }],
    },
    {
      gameType: "quiz_show",
      category: "quizzes",
      groupLabel: "Quiz Show Studio",
      label: "Quiz Show Studio",
      description: "Shared live quiz session challenge",
      mainHubRoute: "/quizzes",
      accent: "gold",
      entryType: "free",
      modes: [{ id: "shared_show_2p", label: "Shared 1v1 Quiz Show", maxPlayers: 2 }],
    },
  );

  // 4. All 14 TRC Quiz Arena categories (22,000+ question bank)
  for (const cat of QUIZ_CATEGORIES) {
    items.push({
      gameType: `trc_quiz_arena:${cat.id}`,
      category: "quizzes",
      groupLabel: "TRC Quiz Arena (22k+ Bank)",
      label: `Quiz Arena · ${cat.shortLabel}`,
      description: cat.description,
      mainHubRoute: "/quizzes/trc-quiz-arena",
      accent: "electric",
      entryType: "free",
      modes: [
        { id: "SPEED_CHALLENGE", label: "Speed Challenge 1v1", maxPlayers: 2 },
        { id: "RISK_REWARD", label: "Risk & Reward 1v1", maxPlayers: 2 },
        { id: "ELADA_LADDER", label: "Elada Ladder 1v1", maxPlayers: 2 },
      ],
    });
  }

  // 5. All 18 standalone TRC Quiz Packs as shared 2-player challenges
  for (const pack of QUIZ_PACK_CATALOG) {
    items.push({
      gameType: `quiz_pack:${pack.id}`,
      category: "quizzes",
      groupLabel: `Quiz Pack · ${pack.fieldGroup}`,
      label: pack.shortTitle,
      description: pack.description,
      mainHubRoute: `/quiz?pack=${pack.id}`,
      accent: "violet",
      entryType: "free",
      modes: [
        { id: "shared_10q", label: "10-Question Shared Duel", maxPlayers: 2 },
        { id: "shared_20q", label: "20-Question Shared Duel", maxPlayers: 2 },
      ],
    });
  }

  return items;
}

export function findConnectionsActivity(gameType: string): ConnectionsActivityItem | undefined {
  return getConnectionsActivityCatalog().find((a) => a.gameType === gameType);
}
