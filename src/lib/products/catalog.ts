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
    tagline: "9 Playable TRC Games & Tabletop Classics",
    summary:
      "Play Ludo 3D, Lagos Property Tycoon, WHOT Arena, Scrabble, Checkers, Penalty Clash, TRC Boxing Championship, TRC Danfo, and JAPA.",
    matchPrefixes: [
      "/games",
      "/danfo",
      "/japa",
      "/ludo",
      "/property-tycoon",
      "/penalty-clash",
    ],
    publicDiscovery: true,
  },
  {
    id: "quiz",
    label: "Quiz",
    shortLabel: "Quiz",
    href: "/quizzes",
    accent: "coral",
    tagline: "Live Shows, 18-Field Practice, CHASE & Quiz Games",
    summary:
      "Play distinct quiz experiences: CHASE, Naija Quiz Arena, Drop Zone Quiz, TRC Quiz Arena game shows, LIVE Companion, and 18-field practice.",
    matchPrefixes: ["/quizzes", "/quiz", "/chase", "/arena", "/leaderboards"],
    publicDiscovery: true,
  },
  {
    id: "connections",
    label: "Connections",
    shortLabel: "Connections",
    href: "/connections",
    accent: "violet",
    tagline: "More Than Dating · Friends, Events, Introductions & Nikah (18+)",
    summary:
      "Adults-only social discovery for friendship, member-hosted activities and events, meet-someone requests, mutual introductions, privacy-controlled relationship discovery, Nikah with optional Wali support, and private Blueprint criteria with watch alerts.",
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
  /** Practical actions players can expect to take inside this game. */
  highlights: readonly string[];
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
  /** Optional short, muted homepage gameplay clip (MP4/WebM) when approved footage is available. */
  previewVideoSrc?: string;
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
      "Roll the dice, bring your tokens onto the board, race around the track, capture rival pieces and get your full team home first. Choose Classic or Naija-style play, practise against the computer, or move into quick matches, private rooms and tournaments. Custom themes and Low-Data mode help tailor the experience to your device.",
    highlights: ["Roll, move and protect four tokens as you race home.", "Capture opponents and plan safe routes around the board.", "Practise against computer players or join rooms and tournaments."],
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
      "Build a Lagos property empire by acquiring neighbourhoods, collecting rent, developing your holdings and trading with rivals while managing your cash. Play relaxed friendly rooms or timed championship rules, invite friends with private room codes, enter tournaments, or watch public matches as a spectator.",
    highlights: ["Acquire Lagos properties, collect rent and develop your portfolio.", "Trade with rivals and manage cash through every turn.", "Play friendly rooms, timed championships or tournaments; spectate public matches."],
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
      "Play Nigerian WHOT in a lively 3D card lounge: match the open card by number or shape, use special cards to disrupt the table, and work to finish your hand before the other players. Practise across 20 offline AI tiers, customise the card table, or join public and private rooms, tournaments and live spectating. Every match is played to a clear winner rather than ending by counting leftover cards.",
    highlights: ["Match numbers and shapes, then use special cards at the right moment.", "Beat 20 offline AI levels or challenge people in online rooms.", "Play each match through to one clear winner—no ending by leftover-card count."],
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
      "Turn your letter rack into high-scoring words on a full 15×15 board. Connect words, use premium squares wisely and balance short safe plays with ambitious scoring moves. Learn against three AI levels, find an online opponent, create private rooms and review completed games while opponents' racks stay private during spectating.",
    highlights: ["Build connected words and maximise double- and triple-score squares.", "Practise against three AI levels or match with other players.", "Host private rooms and study replays after the game."],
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
      "Choose familiar 8×8 English Checkers or the larger 10×10 International Draughts board. Plan captures, force exchanges, protect your pieces and promote them to kings; International rules add flying-king movement. Play solo against AI or challenge a person, and switch between a clean 2D board, 3D tabletop and broadcast view.",
    highlights: ["Choose 8×8 English Checkers or 10×10 International Draughts.", "Plan mandatory captures and promote pieces to kings.", "Play solo or 1v1, with 2D, 3D and TV broadcast views."],
    accessLabel: "Instant Guest Solo · Sign in for Rooms",
    guestPlayable: true,
    requiresSignIn: false,
    platformNotes: ["Desktop & Mobile responsive", "2D default with optional 3D view"],
    economyNote: "Free solo & friendly rooms; wagered tables governed by TRC wallet rules.",
    ctaLabel: "Play Checkers",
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
      "Step up for a 3D penalty shootout: read the keeper, pick your target, take your shot and try to stop your opponent when roles reverse. Build consistency in shooting and goalkeeper drills, progress through Career Mode, test yourself in rated 1v1 matches, or compete in private challenges and tournaments that can go to sudden death.",
    highlights: ["Aim and take penalties, then switch roles to defend the goal.", "Train shooting and goalkeeper timing in dedicated drills.", "Play rated 1v1 matches, Career Mode, private challenges and tournaments."],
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
      "Create and save up to three fighters, shape their appearance, choose an Orthodox or Southpaw stance and develop a style in the gym. Learn techniques, take on CPU championship bouts and build a lasting fight record before stepping into equalised or open tournament brackets. The ring supports both male and female fighter builds and multiple quality settings.",
    highlights: ["Create and customise up to three male or female boxers.", "Choose a stance and fighting style, then train techniques in the gym.", "Fight CPU bouts, track your record and enter championship brackets."],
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
      "Start a Lagos transport hustle and grow from Keke Napep to Korope and Yellow Danfo. Pick up passengers, coordinate your conductor, collect fares, watch fuel and vehicle condition, visit mechanics and handle the pressure of Lagos roads. Save your career, improve your fleet and compare your transport performance on the profit rankings.",
    highlights: ["Grow your fleet from Keke Napep to Korope and Yellow Danfo.", "Pick up passengers, work with conductors and manage fares and fuel.", "Maintain vehicles, obey traffic rules and climb profit rankings."],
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
      "Build an adult life across Lagos, London and Atlanta. Create your character, explore streets and enterable spaces, drive vehicles, meet people, develop relationships, pursue careers and take on quests that shape your routine. JAPA is a connected life-simulation world for adults, with persistent progression and desktop keyboard controls.",
    highlights: ["Explore connected city life across Lagos, London and Atlanta.", "Meet characters, build relationships, drive vehicles and enter interiors.", "Take on quests, develop a career and shape your persistent world."],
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
] as const;

export interface QuizExperienceItem {
  id: string;
  section: "competitive" | "shows" | "practice";
  title: string;
  href: string;
  badge: string;
  accent: ProductAccent;
  accessLabel: string;
  description: string;
  /** Specific play actions and outcomes to make the experience easy to understand. */
  highlights: readonly string[];
  ctaLabel: string;
  image?: string;
}

export const TRC_QUIZ_EXPERIENCES: readonly QuizExperienceItem[] = [
  {
    id: "practice-studio",
    section: "practice",
    title: "18-Field Solo Practice Studio",
    href: "/quizzes#practice-studio",
    badge: "Free Public Play",
    accent: "emerald",
    accessLabel: "Open to Guests — No Sign-In Required",
    description:
      "Build your knowledge at your own pace across 18 subject packs, from Bible and Naija Culture to mathematics, science, technology, history, business, sports and logic. Choose one field or mix them, set your difficulty and round length, switch the timer on or off, then review server-graded answers with explanations, scores and streaks.",
    highlights: ["Choose one of 18 fields or launch a mixed mega-round.", "Set 5–50 questions, choose difficulty and turn the timer on or off.", "Get verified grading, explanations, points and streak tracking."],
    ctaLabel: "Start Free Practice",
    image: "/quiz-show/studio_backdrop.webp",
  },
  {
    id: "live-companion",
    section: "shows",
    title: "LIVE Companion Quizzes",
    href: "/quizzes#live-quizzes",
    badge: "Realtime Host Show",
    accent: "coral",
    accessLabel: "Public Scoreboards · Sign in to Answer",
    description:
      "Join Bible Quiz and General Knowledge rounds while a TRC host is live. Questions and scoreboards stay synchronised with the show, so viewers can follow the same round and signed-in members can submit answers. Box guests can also take part in host-scored oral rounds and eligible loyalty-point activities.",
    highlights: ["Follow host-led Bible and General Knowledge rounds in real time.", "Answer alongside the show and track the public scoreboard.", "Join oral box-guest scoring when invited by the host."],
    image: "/quiz-show/studio_backdrop.webp",
    ctaLabel: "Join Live Quizzes",
  },
  {
    id: "trc-quiz-arena",
    section: "shows",
    title: "TRC Quiz Arena Game Show",
    href: "/quizzes/trc-quiz-arena",
    badge: "3 Quiz Modes · Tournaments",
    accent: "gold",
    accessLabel: "Guest Quick Play · Sign-In for History & Tournaments",
    description:
      "Take the stage in TRC's quiz game show and choose the format that fits your nerve: Speed Challenge, Risk & Reward or Elada Ladder. Play a quick round, learn the scoring rhythm, then sign in to save your history and enter multiplayer elimination tournaments.",
    highlights: ["Pick Speed Challenge, Risk & Reward or Elada Ladder.", "Play a quick round on the TRC studio stage.", "Save your history and enter multiplayer elimination tournaments."],
    ctaLabel: "Enter TRC Quiz Arena",
    image: "/games/trc-quiz-arena/images/ara_host_chidi_1797640181089.jpg",
  },
  {
    id: "chase",
    section: "competitive",
    title: "CHASE Trivia Pursuit",
    href: "/chase",
    badge: "2P / 3P / 4P & Solo",
    accent: "gold",
    accessLabel: "Public Watch · Sign in to Queue or Practice",
    description:
      "CHASE turns general knowledge into a head-to-head pursuit. Take the hot seat, answer across 18 fields and watch the chaser's choices; score for correct answers and earn capture points when you correctly predict an opponent's miss. Play solo or queue for two-, three- or four-player formats.",
    highlights: ["Choose solo, 2-player, 3-player or 4-player pursuit formats.", "Answer across 18 fields while managing hot-seat and chaser turns.", "Earn +2 for correct answers and +6 for a successful capture prediction."],
    ctaLabel: "Enter CHASE",
    image: "/chase/arena_stage_backdrop_1797295944264.jpg",
  },
  {
    id: "quiz-arena",
    section: "competitive",
    title: "Naija Quiz Arena & Stage Show",
    href: "/arena",
    badge: "1v1 & 3P Glicko-2",
    accent: "electric",
    accessLabel: "Public Spectate · Sign in to Queue",
    description:
      "Test your knowledge in server-timed 1v1 or three-player matchmaking across 13 Nigerian and TRC categories. Watch public matches, build your competitive rating by playing, or join staff-hosted Broadcast Quiz Game Show rooms for a studio-style experience.",
    highlights: ["Queue for rated 1v1 or three-player matches.", "Compete across 13 Nigerian and TRC knowledge categories.", "Watch public matches or join hosted broadcast quiz rooms."],
    ctaLabel: "Open Quiz Arena",
    image: "/broadcast-wheel/studio_stage.webp",
  },
  {
    id: "drop-zone",
    section: "competitive",
    title: "Drop Zone Quiz",
    href: "/quizzes/drop-zone",
    badge: "Question → Coin Push",
    accent: "gold",
    accessLabel: "Public Lobby & Spectate · Sign-In to Play",
    description:
      "Drop Zone combines quick-fire questions with an arcade coin pusher. Answer correctly to trigger a coin push; miss, and the same question passes to your opponent. Watch the shelf, time your turns and collect more coins than the other player to win.",
    highlights: ["Answer questions to trigger coin pushes on the arcade shelf.", "A missed answer passes the same question to your opponent.", "Time your plays and collect the most coins to win."],
    ctaLabel: "Enter Drop Zone Quiz",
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
