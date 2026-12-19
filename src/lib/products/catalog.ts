export type ProductAccent = "electric" | "coral" | "emerald" | "gold" | "violet";

export interface ProductDestination {
  id:
    | "games"
    | "quiz"
    | "connections"
    | "host"
    | "coin-market"
    | "raffle"
    | "ajo"
    | "shop"
    | "advertise"
    | "community";
  label: string;
  shortLabel: string;
  href: string;
  accent: ProductAccent;
  tagline: string;
  summary: string;
  matchPrefixes: readonly string[];
  publicDiscovery: boolean;
}

/**
 * Canonical 10 customer-facing TRC product destinations.
 * Every item resolves to a real, implemented route in this repository.
 */
export const TRC_PRIMARY_DESTINATIONS: readonly ProductDestination[] = [
  {
    id: "games",
    label: "Games",
    shortLabel: "Games",
    href: "/games",
    accent: "electric",
    tagline: "11 Playable TRC Originals & Tabletop Classics",
    summary:
      "Play TRC Quiz Arena, Ludo 3D, Lagos Property Tycoon, WHOT Arena, Scrabble, Checkers, Drop Zone, Penalty Clash, TRC Boxing Championship, TRC Danfo, and JAPA.",
    matchPrefixes: [
      "/games",
      "/danfo",
      "/japa",
      "/ludo",
      "/property-tycoon",
      "/penalty-clash",
      "/arena/drop-zone",
    ],
    publicDiscovery: true,
  },
  {
    id: "quiz",
    label: "Quiz",
    shortLabel: "Quiz",
    href: "/quizzes",
    accent: "coral",
    tagline: "Live Companion Quizzes, 18-Field Practice & CHASE",
    summary:
      "Practice free across 18 knowledge fields, play host-led LIVE quizzes, queue 1v1 Naija Quiz Arena, or compete in CHASE.",
    matchPrefixes: ["/quizzes", "/quiz", "/chase", "/arena", "/leaderboards"],
    publicDiscovery: true,
  },
  {
    id: "connections",
    label: "Connections",
    shortLabel: "Connections",
    href: "/connections",
    accent: "violet",
    tagline: "Love, Friends, Nikah & Events (18+)",
    summary:
      "Adults-only social discovery with Love, Friends, Nikah (optional Wali), Events, Requests, Introductions, and Blueprint.",
    matchPrefixes: ["/connections"],
    publicDiscovery: true,
  },
  {
    id: "host",
    label: "Platform Host",
    shortLabel: "Host",
    href: "/host",
    accent: "coral",
    tagline: "LIVE Shows, Box Battles, Stage Tools & Clinic",
    summary:
      "Explore LIVE moderation, TV Stage Wheel, Box Games, Quiz-Show hosting, Gift-Stage overlays, Creator Clinic, and Affiliate Hubs.",
    matchPrefixes: [
      "/host",
      "/live",
      "/battles",
      "/clinic",
      "/affiliates",
      "/tutorials",
    ],
    publicDiscovery: true,
  },
  {
    id: "coin-market",
    label: "Buy & Sell Coin",
    shortLabel: "Coins",
    href: "/marketplace/buy",
    accent: "gold",
    tagline: "KYC-Verified P2P Traders & Ledger Escrow",
    summary:
      "Buy TRC Coins or TikTok Coins from KYC-approved merchants, sell Withdrawable Prize TRC in escrow, and track orders.",
    matchPrefixes: [
      "/marketplace",
      "/coins",
      "/trader",
      "/traders",
      "/wallet",
      "/cashout",
    ],
    publicDiscovery: true,
  },
  {
    id: "raffle",
    label: "Raffle",
    shortLabel: "Raffle",
    href: "/raffle",
    accent: "coral",
    tagline: "Paid Weekday TRC Coin Draws (18+)",
    summary:
      "Scheduled weekday draws funded by TRC Coins with published commit-reveal seeds and transparent prize pools.",
    matchPrefixes: ["/raffle", "/giveaways"],
    publicDiscovery: true,
  },
  {
    id: "ajo",
    label: "Ajo / Isusu",
    shortLabel: "Ajo",
    href: "/ajo",
    accent: "emerald",
    tagline: "Native Rotational Savings Circles",
    summary:
      "Structured group savings rooms with precommitted rotation, Ajo Flex sharing, Rescue Seat protection, and trust scores.",
    matchPrefixes: ["/ajo", "/rooms"],
    publicDiscovery: true,
  },
  {
    id: "shop",
    label: "Shop",
    shortLabel: "Shop",
    href: "/stickers",
    accent: "violet",
    tagline: "Nigerian Slang Sticker Packs & Virtual Gifts",
    summary:
      "Browse free and paid TRC slang sticker packs, animated studio reactions, and contextual gifts for LIVE shows, rooms, and chats.",
    matchPrefixes: ["/stickers", "/shop"],
    publicDiscovery: true,
  },
  {
    id: "advertise",
    label: "Advertise",
    shortLabel: "Advertise",
    href: "/advertise",
    accent: "gold",
    tagline: "Brand Sponsorships, Media Kit & Placements",
    summary:
      "Reach TRC's verified community across homepage banners, live shows, box battles, giveaways, and dedicated partner pages.",
    matchPrefixes: ["/advertise", "/partners", "/sponsors"],
    publicDiscovery: true,
  },
  {
    id: "community",
    label: "Community",
    shortLabel: "Community",
    href: "/community",
    accent: "emerald",
    tagline: "Mumcy Imisi, Feeds, Gifters, Events & Clan HQ",
    summary:
      "Connect with Mumcy Imisi's daily community HQ, social activity feed, member directory, top gifters, birthdays, and trailers.",
    matchPrefixes: [
      "/community",
      "/feed",
      "/directory",
      "/gifters",
      "/subscribers",
      "/birthdays",
      "/albums",
      "/trailers",
      "/recap",
      "/help",
      "/passport",
      "/missions",
      "/referrals",
    ],
    publicDiscovery: true,
  },
] as const;

export type GameCategory = "board-card" | "3d-world" | "arcade-sport";

export type GameVisualKey =
  | "ludo"
  | "property-tycoon"
  | "whot"
  | "scrabble"
  | "checkers"
  | "drop-zone"
  | "penalty-clash"
  | "boxing"
  | "danfo"
  | "japa"
  | "trc-quiz-arena";

export interface TrcGameCatalogItem {
  id: GameVisualKey;
  title: string;
  subtitle: string;
  href: string;
  secondaryHref?: string;
  secondaryLabel?: string;
  category: GameCategory;
  categoryLabel: string;
  accent: ProductAccent;
  players: string;
  modes: readonly string[];
  description: string;
  accessLabel: string;
  guestPlayable: boolean;
  requiresSignIn: boolean;
  adultOnly18Plus?: boolean;
  desktopKeyboardOnly?: boolean;
  platformNotes: readonly string[];
  economyNote: string;
  featured?: boolean;
  ctaLabel: string;
  /** Verified real asset in public/ when available (never Godot default placeholder icons). */
  assetImage?: string;
}

/**
 * Complete catalogue of genuine, operational non-quiz games in TRC.
 * Note: No standalone Jackpot game exists in this repository and none is listed.
 */
export const TRC_GAMES_CATALOG: readonly TrcGameCatalogItem[] = [
  {
    id: "ludo",
    title: "Ludo 3D",
    subtitle: "Classic & Naija Ludo",
    href: "/ludo",
    secondaryHref: "/ludo/computer",
    secondaryLabel: "Play Computer Free",
    category: "board-card",
    categoryLabel: "3D Board",
    accent: "electric",
    players: "2–4 Players",
    modes: [
      "Play vs Computer",
      "Quick Play",
      "Private Rooms",
      "Tournaments",
      "Collectible Themes",
    ],
    description:
      "Traditional Nigerian and Classic Ludo rendered in 3D with Low-Data mode, custom board themes, match history, private rooms, and tournaments.",
    accessLabel: "Guest Computer Play · Sign in for Online",
    guestPlayable: true,
    requiresSignIn: false,
    platformNotes: ["Desktop & Mobile WebGL 2", "Low-Data mode supported"],
    economyNote: "Free computer & friendly tables; real-value rooms strictly feature-gated.",
    featured: true,
    ctaLabel: "Play Ludo 3D",
  },
  {
    id: "property-tycoon",
    title: "Lagos Property Tycoon",
    subtitle: "3D Lagos Real Estate Board",
    href: "/property-tycoon",
    category: "board-card",
    categoryLabel: "3D Board",
    accent: "gold",
    players: "2–6 Players",
    modes: [
      "Friendly Rooms",
      "Timed Championship",
      "Bankruptcy Mode",
      "Tournaments",
      "Live Spectators",
    ],
    description:
      "Buy, develop, and trade iconic Lagos neighbourhoods in a 3D server-authoritative board game with private room codes, live spectators, and tournaments.",
    accessLabel: "Public Hub & Spectate · Sign in to Play",
    guestPlayable: false,
    requiresSignIn: true,
    platformNotes: ["Desktop & Mobile WebGL", "Public match spectating open"],
    economyNote: "Friendly no-stake rooms available; stake modes remain feature-gated.",
    featured: true,
    ctaLabel: "Open Property Tycoon",
  },
  {
    id: "whot",
    title: "WHOT Arena",
    subtitle: "3D Nigerian Card Lounge",
    href: "/games/whot-arena",
    secondaryHref: "/games/whot-arena/leaderboard",
    secondaryLabel: "Leaderboard",
    category: "board-card",
    categoryLabel: "3D Card",
    accent: "coral",
    players: "Solo AI & Multiplayer",
    modes: [
      "20 Computer AI Tiers",
      "Quick Match",
      "Private & Public Rooms",
      "Tournaments",
      "Live Spectating",
    ],
    description:
      "Authentic Nigerian Whot inside a 3D lounge with custom card themes, rule studio, voice announcer, 20 offline AI tiers, and online rooms.",
    accessLabel: "Free Offline Practice · Sign in for Online",
    guestPlayable: true,
    requiresSignIn: false,
    platformNotes: ["Desktop & Mobile WebGL", "Offline practice works without sign-in"],
    economyNote: "Free practice & tables; paid stake tables require eligibility & admin gate.",
    featured: true,
    ctaLabel: "Enter WHOT Arena",
  },
  {
    id: "scrabble",
    title: "Scrabble",
    subtitle: "15×15 Tournament Word Board",
    href: "/games/scrabble",
    secondaryHref: "/games/scrabble/solo",
    secondaryLabel: "Solo Practice",
    category: "board-card",
    categoryLabel: "Board Game",
    accent: "emerald",
    players: "Solo & 2–4 Players",
    modes: [
      "Solo vs AI (3 Tiers)",
      "Matchmaking",
      "Private Rooms",
      "Private-Rack Spectate",
      "Replay Analysis",
    ],
    description:
      "Authoritative 15×15 Scrabble with 100-tile bag, Standard English & Nigerian word dictionaries, private racks, board skins, and room play.",
    accessLabel: "Public Hub & Solo · Sign in for Rooms",
    guestPlayable: true,
    requiresSignIn: false,
    platformNotes: ["Desktop & Mobile responsive", "No WebGL required"],
    economyNote: "Free tables supported; TRC Coin wager tables strictly ledger-authoritative.",
    ctaLabel: "Play Scrabble",
  },
  {
    id: "checkers",
    title: "Checkers / Draughts",
    subtitle: "8×8 English & 10×10 International",
    href: "/games/checkers",
    secondaryHref: "/games/checkers/solo",
    secondaryLabel: "Solo vs AI",
    category: "board-card",
    categoryLabel: "Board Game",
    accent: "violet",
    players: "Solo & 1v1",
    modes: [
      "8×8 English Checkers",
      "10×10 International Draughts",
      "Solo vs AI",
      "2D & 3D Tabletop",
      "TV Broadcast View",
    ],
    description:
      "Play classic 8×8 English Checkers or 10×10 International Draughts with mandatory captures, flying kings, 2D/3D tabletop toggle, and room matchmaking.",
    accessLabel: "Instant Guest Solo · Sign in for Rooms",
    guestPlayable: true,
    requiresSignIn: false,
    platformNotes: ["Desktop & Mobile responsive", "2D default with optional 3D view"],
    economyNote: "Free solo & friendly rooms; wagered tables governed by TRC wallet rules.",
    ctaLabel: "Play Checkers",
  },
  {
    id: "drop-zone",
    title: "Drop Zone",
    subtitle: "3D Coin Pusher Arcade",
    href: "/arena/drop-zone",
    category: "arcade-sport",
    categoryLabel: "3D Arcade",
    accent: "gold",
    players: "Solo, 1v1 & Daily Open",
    modes: [
      "1v1 Multiplayer",
      "Solo vs Computer",
      "Daily Seeded Open",
      "Private Rooms",
      "Friend Challenges",
    ],
    description:
      "Server-authoritative 3D coin pusher cabinet where every drop is physics-verified. Compete in 1v1 duels, challenge friends, or climb the Daily Seeded Open.",
    accessLabel: "Public Lobby & Spectate · Sign in to Play",
    guestPlayable: false,
    requiresSignIn: true,
    platformNotes: ["Desktop & Mobile", "Low-Data mode toggle supported"],
    economyNote: "Match scoreboard points only — does not credit or debit TRC Coin wallets.",
    featured: true,
    ctaLabel: "Play Drop Zone",
  },
  {
    id: "penalty-clash",
    title: "Penalty Clash",
    subtitle: "3D Football Shootouts",
    href: "/penalty-clash",
    category: "arcade-sport",
    categoryLabel: "3D Sports",
    accent: "electric",
    players: "Solo, 1v1 & Tournaments",
    modes: [
      "Rated 1v1 Quick Match",
      "Play vs Computer",
      "Shooting & Keeper Drills",
      "Career Mode",
      "Private Rooms & Tournaments",
    ],
    description:
      "High-stakes 3D football penalty shootouts featuring hidden target locks, shot techniques, sudden death, career progressions, and trophy tournaments.",
    accessLabel: "TRC Account Required",
    guestPlayable: false,
    requiresSignIn: true,
    platformNotes: ["Desktop & Mobile tap zone controls", "Friend challenges supported"],
    economyNote: "Free play & rated rankings by default.",
    featured: true,
    ctaLabel: "Enter Penalty Clash",
    assetImage: "/gift-engine/gifts/top-corner-football.webp",
  },
  {
    id: "boxing",
    title: "TRC Boxing Championship",
    subtitle: "3D Ring Combat & Career",
    href: "/games/boxing",
    category: "arcade-sport",
    categoryLabel: "3D Sports",
    accent: "gold",
    players: "Solo Career, CPU & Brackets",
    modes: [
      "CPU Championship Bouts",
      "3 Saved Boxers",
      "Gym Training & Techniques",
      "Equalised & Open Brackets",
      "TRC Boxing Shop",
    ],
    description:
      "Realistic 3D championship boxing inside a competition TRC ring featuring custom male & female fighters, Orthodox and Southpaw stances, 5 fighting styles, gym progression, and permanent fight records.",
    accessLabel: "TRC Account Required",
    guestPlayable: false,
    requiresSignIn: true,
    platformNotes: ["Desktop & Mobile WebGL 2", "Low / Medium / High quality tiers"],
    economyNote:
      "Free career & CPU bouts; live TRC Coin shop purchasing remains strictly feature-gated until verified.",
    featured: true,
    ctaLabel: "Enter The Ring",
  },
  {
    id: "danfo",
    title: "TRC Danfo",
    subtitle: "Lagos Transport Career Sim",
    href: "/danfo",
    category: "3d-world",
    categoryLabel: "3D Driving Sim",
    accent: "gold",
    players: "Single-Player Career",
    modes: [
      "3D Lagos Career",
      "Keke Napep to Danfo Fleet",
      "Cloud Career Save",
      "Profit Rankings",
      "Lagos Traffic Camera",
    ],
    description:
      "Build a Lagos commercial transport career from Keke Napep to Korope and Yellow Danfo — manage conductors, passengers, fuel, mechanics, and traffic rules.",
    accessLabel: "TRC Account Required",
    guestPlayable: false,
    requiresSignIn: true,
    platformNotes: [
      "WebGL 3D",
      "Keyboard controls + optional in-game touch toggle",
    ],
    economyNote: "In-game naira career balance is strictly separate from TRC Coins.",
    featured: true,
    ctaLabel: "Drive TRC Danfo",
  },
  {
    id: "japa",
    title: "JAPA",
    subtitle: "18+ Living Human World",
    href: "/japa",
    category: "3d-world",
    categoryLabel: "3D Life Sim · 18+",
    accent: "violet",
    players: "Single-Player Connected World",
    modes: [
      "Lagos, London & Atlanta",
      "Drivable Vehicles & Interiors",
      "Quests, Career & Civic Life",
      "Server-Authoritative Progression",
    ],
    description:
      "An adult 3D life simulation spanning Lagos, London, and Atlanta with enterable spaces, careers, relationships, quests, and persistent world systems.",
    accessLabel: "18+ Locked Age Gate · Desktop Keyboard Only",
    guestPlayable: false,
    requiresSignIn: true,
    adultOnly18Plus: true,
    desktopKeyboardOnly: true,
    platformNotes: [
      "Adults 18+ only (locked self-declared date of birth)",
      "Desktop/laptop keyboard required (WASD + E) — touch controls not available yet",
      "WebGL 2 required",
    ],
    economyNote: "Strictly isolated world economy — zero connection to TRC Coins.",
    featured: true,
    ctaLabel: "Open JAPA (18+ Desktop)",
  },
  {
    id: "trc-quiz-arena",
    title: "TRC Quiz Arena",
    subtitle: "3-Mode Trivia Stage & Multiplayer Tournaments",
    href: "/games/trc-quiz-arena",
    secondaryHref: "/games/trc-quiz-arena/tournaments",
    secondaryLabel: "Tournament Hub",
    category: "board-card",
    categoryLabel: "Game Show & Tournaments",
    accent: "gold",
    players: "Solo vs AI or Up to 60 in Tournaments",
    modes: [
      "Speed Challenge (Simultaneous Race · No Skip)",
      "Risk & Reward (Answer or Skip)",
      "Elada Match — Ladder Match (12-Rung Briefcase Climb)",
      "Multiplayer Elimination Tournaments (1v1, 3P, 4P & 6P)",
    ],
    description:
      "Choose your competitive style: answer fastest in Speed Challenge, take calculated risks in Risk & Reward, or climb the 12-rung tower in Elada Match — Ladder Match across 22,000+ verified global & Nigerian questions.",
    accessLabel: "Guest Quick Play · TRC Sign-In for History & Tournaments",
    guestPlayable: true,
    requiresSignIn: false,
    platformNotes: [
      "3D WebGL Game-Show Stage with automatic architectural fallback",
      "Unified universal speed scoring (+200 max / −150 wrong) across all 3 formats",
      "Works on mobile touch & desktop keyboard",
    ],
    economyNote:
      "Solo & guest play are free mock-only rounds; free multiplayer tournaments run live while paid coin entries stay compliance-disabled.",
    featured: true,
    ctaLabel: "PLAY NOW",
    assetImage: "/games/trc-quiz-arena/images/ara_host_chidi_1797640181089.jpg",
  },
] as const;

export interface QuizExperienceItem {
  id: string;
  title: string;
  href: string;
  badge: string;
  accent: ProductAccent;
  accessLabel: string;
  description: string;
  ctaLabel: string;
  image?: string;
}

export const TRC_QUIZ_EXPERIENCES: readonly QuizExperienceItem[] = [
  {
    id: "practice-studio",
    title: "18-Field Solo Practice Studio",
    href: "/quizzes#practice-studio",
    badge: "Free Public Play",
    accent: "emerald",
    accessLabel: "Open to Guests — No Sign-In Required",
    description:
      "Server-graded practice rounds across Bible, Naija Culture, STEM, History, Law, Sports, Finance, and Logic with instant explanations.",
    ctaLabel: "Start Free Practice",
    image: "/quiz-show/studio_backdrop.webp",
  },
  {
    id: "live-companion",
    title: "LIVE Companion Quizzes",
    href: "/quizzes#live-quizzes",
    badge: "Realtime Host Show",
    accent: "coral",
    accessLabel: "Public Scoreboards · Sign in to Answer",
    description:
      "Answer live Bible Quiz and General Knowledge rounds synced in real time with TRC hosts, oral box-guest scoring, and loyalty points.",
    ctaLabel: "Join Live Quizzes",
  },
  {
    id: "chase",
    title: "CHASE Trivia Pursuit",
    href: "/chase",
    badge: "2P / 3P / 4P & Solo",
    accent: "gold",
    accessLabel: "Public Watch · Sign in to Queue or Practice",
    description:
      "Strategic hot-seat and chaser trivia across 18 fields: score +2 for right answers and +6 captures when predicting opponent misses.",
    ctaLabel: "Enter CHASE",
    image: "/chase/arena_stage_backdrop_1797295944264.jpg",
  },
  {
    id: "quiz-arena",
    title: "Naija Quiz Arena & Stage Show",
    href: "/arena",
    badge: "1v1 & 3P Glicko-2",
    accent: "electric",
    accessLabel: "Public Spectate · Sign in to Queue",
    description:
      "Server-timed 1v1 and 3-player competitive matchmaking across 13 Nigerian & TRC categories, plus staff-hosted Broadcast Quiz Game Show rooms.",
    ctaLabel: "Open Quiz Arena",
    image: "/broadcast-wheel/studio_stage.webp",
  },
] as const;

export const ACCENT_STYLES: Record<
  ProductAccent,
  {
    hex: string;
    softBg: string;
    border: string;
    text: string;
    pillActive: string;
    badge: string;
    dot: string;
  }
> = {
  electric: {
    hex: "#2E6BFF",
    softBg: "bg-[#2E6BFF]/14",
    border: "border-[#2E6BFF]/35",
    text: "text-[#6BA0FF]",
    pillActive:
      "bg-[#2E6BFF] text-white shadow-[0_8px_22px_-8px_rgba(46,107,255,0.75)]",
    badge: "border-[#2E6BFF]/40 bg-[#2E6BFF]/16 text-[#99BDFF]",
    dot: "bg-[#2E6BFF]",
  },
  coral: {
    hex: "#FF5A36",
    softBg: "bg-[#FF5A36]/14",
    border: "border-[#FF5A36]/35",
    text: "text-[#FF8568]",
    pillActive:
      "bg-[#FF5A36] text-white shadow-[0_8px_22px_-8px_rgba(255,90,54,0.75)]",
    badge: "border-[#FF5A36]/40 bg-[#FF5A36]/16 text-[#FFB09D]",
    dot: "bg-[#FF5A36]",
  },
  emerald: {
    hex: "#2CEAA3",
    softBg: "bg-[#10B981]/15",
    border: "border-[#2CEAA3]/35",
    text: "text-[#2CEAA3]",
    pillActive:
      "bg-[#10B981] text-[#04130D] shadow-[0_8px_22px_-8px_rgba(16,185,129,0.7)]",
    badge: "border-[#2CEAA3]/40 bg-[#10B981]/16 text-[#6EE7B7]",
    dot: "bg-[#2CEAA3]",
  },
  gold: {
    hex: "#F5C542",
    softBg: "bg-[#F5C542]/14",
    border: "border-[#F5C542]/35",
    text: "text-[#F7D272]",
    pillActive:
      "bg-[#F5C542] text-[#070D1F] shadow-[0_8px_22px_-8px_rgba(245,197,66,0.7)]",
    badge: "border-[#F5C542]/40 bg-[#F5C542]/15 text-[#FDE68A]",
    dot: "bg-[#F5C542]",
  },
  violet: {
    hex: "#8B5CF6",
    softBg: "bg-[#8B5CF6]/15",
    border: "border-[#A78BFA]/35",
    text: "text-[#C4B5FD]",
    pillActive:
      "bg-[#8B5CF6] text-white shadow-[0_8px_22px_-8px_rgba(139,92,246,0.75)]",
    badge: "border-[#A78BFA]/40 bg-[#8B5CF6]/18 text-[#DDD6FE]",
    dot: "bg-[#A78BFA]",
  },
};
