export type StickerCulturalVerificationStatus =
  | "editorial_verified"
  | "pending_native_review";

export interface StickerCategorySeed {
  slug: string;
  name: string;
  description: string;
  sortOrder: number;
}

export interface StickerPackSeed {
  slug: string;
  title: string;
  description: string;
  categorySlug: string;
  priceTrc: number;
  isFree: boolean;
  isGiftable: boolean;
  isLimitedEdition: boolean;
  coverAssetUrl: string;
}

export interface StickerItemSeed {
  slug: string;
  phrase: string;
  assetUrl: string;
  meaning: string;
  exampleUsage: string;
  language: string;
  regionalOrigin: string | null;
  variantSpellings: string[];
  searchTags: string[];
  categorySlug: string;
  packSlug: string;
  moderationClass: "all_ages" | "mild_banter";
  culturalVerificationStatus: StickerCulturalVerificationStatus;
  sourceNotes: string;
  licenceInfo: string;
  approvalStatus: "approved" | "in_review";
  version: number;
  accentHex: string;
  glyph: string;
}

export interface SimpleGiftCatalogSeed {
  slug: string;
  title: string;
  description: string;
  priceTrc: number;
  assetUrl: string;
  sortOrder: number;
  accentHex: string;
  glyph: string;
}

export const STICKER_CATEGORIES_SEED: ReadonlyArray<StickerCategorySeed> = [
  { slug: "naija-classics", name: "Naija Classics", description: "Timeless everyday Nigerian expressions recognised across generations.", sortOrder: 1 },
  { slug: "pidgin-palace", name: "Pidgin Palace", description: "Sharp Nigerian Pidgin punchlines for game rooms and chats.", sortOrder: 2 },
  { slug: "yoruba-street-talk", name: "Yoruba Street Talk", description: "Expressive Yoruba phrases reviewed with native speakers.", sortOrder: 3 },
  { slug: "igbo-expressions", name: "Igbo Expressions", description: "Vibrant Igbo expressions reviewed with native speakers.", sortOrder: 4 },
  { slug: "hausa-expressions", name: "Hausa Expressions", description: "Northern Nigerian Hausa expressions reviewed with native speakers.", sortOrder: 5 },
  { slug: "other-regional", name: "Other Nigerian Regional Expressions", description: "Efik, Ibibio, Edo, Tiv, Urhobo and cross-regional sayings.", sortOrder: 6 },
  { slug: "gen-z-naija", name: "Gen Z Naija", description: "Fast-moving youth pop culture and social banter phrases.", sortOrder: 7 },
  { slug: "respect-and-hype", name: "Respect and Hype", description: "Show respect, hype winners, and applaud clutch plays.", sortOrder: 8 },
  { slug: "friendly-roast", name: "Friendly Roast", description: "Playful teasing after captures and close finishes.", sortOrder: 9 },
  { slug: "football-banter", name: "Football Banter", description: "Matchday energy, bragging rights, and tactical banter.", sortOrder: 10 },
  { slug: "wahala-collection", name: "Wahala Collection", description: "Dramatic moments, misdirections, and shock reveals.", sortOrder: 11 },
  { slug: "hustle-and-lifestyle", name: "Hustle and Lifestyle", description: "Soft life, daily grind, and winning mindset.", sortOrder: 12 },
  { slug: "love-and-friendship", name: "Love and Friendship", description: "Warm vibes, brotherhood, sisterhood, and alliance building.", sortOrder: 13 },
  { slug: "celebration-and-appreciation", name: "Celebration and Appreciation", description: "Cheers, milestones, and thank-you reactions.", sortOrder: 14 },
  { slug: "premium-limited-editions", name: "Premium Limited Editions", description: "Special collector TRC Obsidian Gold editions.", sortOrder: 15 },
];

export const STICKER_PACKS_SEED: ReadonlyArray<StickerPackSeed> = [
  {
    slug: "starter-reactions",
    title: "TRC Starter Reactions",
    description: "Free platform-wide reaction stickers for Chase, Arena, and DMs.",
    categorySlug: "respect-and-hype",
    priceTrc: 0,
    isFree: true,
    isGiftable: false,
    isLimitedEdition: false,
    coverAssetUrl: "/stickers/trc/react-fire.svg",
  },
  {
    slug: "naija-classics-vol-1",
    title: "Naija Classics Vol. 1",
    description: "Beloved Nigerian classics for everyday banter and victory calls.",
    categorySlug: "naija-classics",
    priceTrc: 200,
    isFree: false,
    isGiftable: true,
    isLimitedEdition: false,
    coverAssetUrl: "/stickers/trc/you-too-much.svg",
  },
  {
    slug: "pidgin-palace-vol-1",
    title: "Pidgin Palace Vol. 1",
    description: "Expressive Pidgin reactions built for Chase captures and misdirections.",
    categorySlug: "pidgin-palace",
    priceTrc: 250,
    isFree: false,
    isGiftable: true,
    isLimitedEdition: false,
    coverAssetUrl: "/stickers/trc/e-choke.svg",
  },
  {
    slug: "yoruba-street-talk-vol-1",
    title: "Yoruba Street Talk Vol. 1",
    description: "Street-smart Yoruba idioms and hype phrases (curated with review workflow).",
    categorySlug: "yoruba-street-talk",
    priceTrc: 250,
    isFree: false,
    isGiftable: true,
    isLimitedEdition: false,
    coverAssetUrl: "/stickers/trc/soro-soke.svg",
  },
  {
    slug: "igbo-regional-gems-vol-1",
    title: "Indigenous & Regional Gems Vol. 1",
    description: "Igbo, Hausa, Efik/Ibibio and cross-regional Nigerian phrases.",
    categorySlug: "igbo-expressions",
    priceTrc: 300,
    isFree: false,
    isGiftable: true,
    isLimitedEdition: false,
    coverAssetUrl: "/stickers/trc/achalugo.svg",
  },
  {
    slug: "genz-wahala-roast-vol-1",
    title: "Gen Z, Wahala & Friendly Roast",
    description: "High-energy banter, shock captures, and playful roasts.",
    categorySlug: "gen-z-naija",
    priceTrc: 300,
    isFree: false,
    isGiftable: true,
    isLimitedEdition: false,
    coverAssetUrl: "/stickers/trc/no-gree-for-anybody.svg",
  },
  {
    slug: "football-hustle-love-vol-1",
    title: "Hustle, Banter & Friendship",
    description: "Football banter, hustle motivation, clan friendship, Soft Life, Japa, and Packaging.",
    categorySlug: "hustle-and-lifestyle",
    priceTrc: 250,
    isFree: false,
    isGiftable: true,
    isLimitedEdition: false,
    coverAssetUrl: "/stickers/trc/soft-life.svg",
  },
  {
    slug: "trc-gold-limited-ed",
    title: "TRC Gold Crown Collector Pack",
    description: "Limited Obsidian Gold collector edition celebrating TRC champions, clutch streaks, and hot-seat royalty.",
    categorySlug: "premium-limited-editions",
    priceTrc: 400,
    isFree: false,
    isGiftable: true,
    isLimitedEdition: true,
    coverAssetUrl: "/stickers/trc/trc-crown-mvp.svg",
  },
];

type RawStickerRow = [
  slug: string,
  phrase: string,
  packSlug: string,
  categorySlug: string,
  language: string,
  meaning: string,
  exampleUsage: string,
  variants: string[],
  tags: string[],
  verification: StickerCulturalVerificationStatus,
  accentHex: string,
  glyph: string,
];

const RAW_STICKERS: RawStickerRow[] = [
  // Free Starter Reaction Pack (8)
  ["react-thumbs-up", "Solid!", "starter-reactions", "respect-and-hype", "English", "Quick thumbs-up approval reaction.", "Solid pick right there!", ["Thumbs Up"], ["thumbs", "up", "like", "nice"], "editorial_verified", "#22c55e", "UP"],
  ["react-thumbs-down", "Not That!", "starter-reactions", "friendly-roast", "English", "Playful thumbs-down reaction.", "Nope, wrong trap!", ["Thumbs Down"], ["thumbs", "down", "nope"], "editorial_verified", "#f43f5e", "NO"],
  ["react-laugh", "Haha!", "starter-reactions", "celebration-and-appreciation", "English", "Good-natured laughter reaction.", "Haha you fell for my bluff!", ["LOL", "Laugh"], ["laugh", "haha", "lol"], "editorial_verified", "#f59e0b", "HA"],
  ["react-shock", "Whoa!", "starter-reactions", "wahala-collection", "English", "Surprise shock reaction after a twist.", "Whoa, double capture!", ["Shock", "Shook"], ["shock", "whoa", "omg"], "editorial_verified", "#a855f7", "!!"],
  ["react-fire", "On Fire!", "starter-reactions", "respect-and-hype", "English", "Fire hype reaction for hot streaks.", "Three captures in a row — on fire!", ["Fire"], ["fire", "hot", "streak"], "editorial_verified", "#f97316", "**"],
  ["react-praise", "Big Respect!", "starter-reactions", "celebration-and-appreciation", "English", "Appreciation applause reaction.", "Big respect to the finalist.", ["Praise", "Clap"], ["praise", "clap", "respect"], "editorial_verified", "#eab308", "GG"],
  ["react-tease", "Caught You!", "starter-reactions", "friendly-roast", "English", "Playful teasing after reading a bluff.", "Caught you in the hot seat!", ["Gotcha"], ["tease", "caught", "chase"], "editorial_verified", "#38bdf8", "OK"],
  ["react-ggs", "Good Game", "starter-reactions", "love-and-friendship", "English", "Respectful end-of-match handshake salute.", "Good game everyone, rematch soon.", ["GG"], ["gg", "respect", "handshake"], "editorial_verified", "#10b981", "+1"],

  // Naija Classics Vol. 1 (8)
  ["you-too-much", "You too much", "naija-classics-vol-1", "respect-and-hype", "Nigerian Pidgin", "High praise meaning you did wonderfully or impressed everyone.", "You too much! Nobody expected that answer.", ["U too much"], ["praise", "respect", "classic", "champion"], "editorial_verified", "#eab308", "★"],
  ["my-oga-at-the-top", "My oga at the top", "naija-classics-vol-1", "respect-and-hype", "Nigerian Pidgin", "Playful or respectful salute to someone leading or in charge.", "Respect to the leaderboard leader — my oga at the top!", ["Oga at the top"], ["oga", "boss", "leader", "respect"], "editorial_verified", "#f59e0b", "♛"],
  ["gbam", "Gbam", "naija-classics-vol-1", "naija-classics", "Nigerian slang / Yoruba origin (pending native review)", "Used to express emphatic agreement — 'exact hit' or 'spot on'.", "Wait, that was the exact answer — gbam!", ["Gbaam"], ["exact", "agree", "spot on"], "pending_native_review", "#22c55e", "◆"],
  ["no-wahala", "No wahala", "naija-classics-vol-1", "love-and-friendship", "Nigerian Pidgin", "No problem, no trouble, all is calm.", "We lost that round? No wahala, next stage is ours.", ["No problem"], ["calm", "peace", "ok"], "editorial_verified", "#10b981", "✓"],
  ["wetin", "Wetin?", "naija-classics-vol-1", "pidgin-palace", "Nigerian Pidgin", "'What?' or 'What happened?' — puzzled surprise.", "Wait, how did three chasers pick Option D? Wetin?", ["Wetin happen"], ["what", "confused", "question"], "editorial_verified", "#38bdf8", "?"],
  ["i-sabi", "I sabi", "naija-classics-vol-1", "respect-and-hype", "Nigerian Pidgin", "'I know it well' / 'I am skilled at this'.", "Don't test me on Nigerian history, I sabi!", ["Me sabi"], ["know", "smart", "confident"], "editorial_verified", "#a855f7", "✓"],
  ["shine-your-eye", "Shine your eye", "naija-classics-vol-1", "friendly-roast", "Nigerian Pidgin", "Stay sharp and alert so nobody tricks or captures you.", "Shine your eye on this hot-seat question!", ["Shine ya eye"], ["alert", "careful", "sharp"], "editorial_verified", "#f97316", "◉"],
  ["woto-woto", "Woto woto", "naija-classics-vol-1", "football-banter", "Nigerian Pidgin / Pop Slang", "Thoroughly or decisively outplaying an opponent (pending native verification of origin).", "That scoreboard win was pure woto woto banter!", ["Woto-woto"], ["win", "football", "banter"], "pending_native_review", "#ef4444", "⚡"],

  // Pidgin Palace Vol. 1 (9)
  ["e-choke", "E choke", "pidgin-palace-vol-1", "respect-and-hype", "Nigerian Pidgin", "Expression of astonishment when a moment or win feels overwhelming or impressive.", "Four captures in Stage 1 — e choke!", ["E chok"], ["shock", "hype", "impressive"], "editorial_verified", "#f97316", "🔥"],
  ["shey-you-dey-whine-me", "Shey you dey whine me?", "pidgin-palace-vol-1", "wahala-collection", "Nigerian Pidgin", "'Are you kidding / teasing me?' — playful disbelief.", "You picked that wrong option on purpose? Shey you dey whine me?", ["Dey whine me?"], ["tease", "disbelief", "banter"], "editorial_verified", "#eab308", "?!"],
  ["dey-play", "Dey play", "pidgin-palace-vol-1", "friendly-roast", "Nigerian Pidgin", "Playful warning meaning 'Keep joking around and find out / stay overconfident'.", "Thinks nobody will catch him — dey play!", ["Just dey play"], ["tease", "warning", "banter"], "editorial_verified", "#38bdf8", "♠"],
  ["e-don-cast", "E don cast", "pidgin-palace-vol-1", "wahala-collection", "Nigerian Pidgin", "The secret or bluff has been exposed.", "Every chaser spotted the trick — e don cast!", ["Don cast"], ["exposed", "caught", "busted"], "editorial_verified", "#ef4444", "✕"],
  ["take-am-play", "Take am play", "pidgin-palace-vol-1", "friendly-roast", "Nigerian Pidgin", "Playful caution not to underestimate someone or take things lightly.", "Don't underestimate this challenger — take am play!", ["Carry am play"], ["careful", "banter"], "editorial_verified", "#f59e0b", "⚠"],
  ["yawa-don-gas", "Yawa don gas", "pidgin-palace-vol-1", "wahala-collection", "Nigerian Pidgin", "Trouble has escalated / sudden drama in the room.", "Three chasers locked the same capture — yawa don gas!", ["Yawa gas"], ["drama", "trouble", "wahala"], "editorial_verified", "#e11d48", "💥"],
  ["if-e-reach-your-turn", "If e reach your turn", "pidgin-palace-vol-1", "friendly-roast", "Nigerian Pidgin", "Playful challenge daring the other player to do better when it's their hot seat.", "If e reach your turn, answer faster than that!", ["Reach your turn"], ["dare", "challenge", "turn"], "editorial_verified", "#a855f7", "→"],
  ["no-be-juju-be-dat", "No be juju be dat", "pidgin-palace-vol-1", "wahala-collection", "Nigerian Pidgin", "Joking astonishment at an uncanny prediction — 'Isn't that magic?'", "How did you predict my exact mistake three times? No be juju be dat?", ["No be juju be that"], ["mindread", "prediction", "astonished"], "editorial_verified", "#8b5cf6", "✦"],
  ["die-am", "Die am", "pidgin-palace-vol-1", "friendly-roast", "Nigerian Pidgin / Street Slang", "Drop the issue, let it go, or finish a round decisively (context-dependent; pending review).", "Stage 1 is over, die am and focus on the Final.", ["Die matter"], ["drop it", "move on"], "pending_native_review", "#64748b", "■"],

  // Yoruba Street Talk Vol. 1 (7)
  ["iskelebe-ti-o-lele", "Iskelebe ti o lele", "yoruba-street-talk-vol-1", "yoruba-street-talk", "Yoruba (pending native review)", "Owner-submitted Yoruba expression pending native-speaker spelling and meaning verification.", "Pending verified usage example.", ["Iskelebe"], ["yoruba", "pending-review"], "pending_native_review", "#f59e0b", "◈"],
  ["wagbayi", "Wagbayi", "yoruba-street-talk-vol-1", "yoruba-street-talk", "Yoruba / Lagos Slang (pending native review)", "Expressive approval / acknowledgment; exact Yoruba orthography and nuance pending native verification.", "Pending verified usage example.", ["Wa gbayi"], ["yoruba", "hype", "pending-review"], "pending_native_review", "#eab308", "★"],
  ["omo", "Omo", "yoruba-street-talk-vol-1", "naija-classics", "Yoruba origin / Nationwide Nigerian Slang", "All-purpose exclamation of surprise, awe, fatigue, or amazement depending on tone.", "Omo! That final sudden-death round had me shaking.", ["Omoo"], ["shock", "awe", "classic"], "editorial_verified", "#f97316", "○"],
  ["o-por", "O por / Opo", "yoruba-street-talk-vol-1", "yoruba-street-talk", "Yoruba (pending native review)", "Literally 'It is plentiful / abundant' (ọ̀pọ̀); formal orthography pending native verification.", "O por! Look at all those leaderboard points.", ["Opo", "O po"], ["plenty", "abundance", "yoruba"], "pending_native_review", "#22c55e", "∞"],
  ["soro-soke", "Soro soke", "yoruba-street-talk-vol-1", "yoruba-street-talk", "Yoruba", "'Speak up' or 'Make your voice heard clearly'.", "Speak up in chat — Soro soke!", ["Soro soke werey"], ["speak", "voice", "yoruba"], "editorial_verified", "#06b6d4", "📣"],
  ["pressure-ti-wa", "Pressure ti wa", "yoruba-street-talk-vol-1", "yoruba-street-talk", "Yoruba / Mixed Nigerian Slang (pending native review)", "Signals mounting tension or competitive pressure in the match (pending native verification).", "Sudden death tied at 28-28 — pressure ti wa!", ["Pressure wa"], ["tension", "clutch", "yoruba"], "pending_native_review", "#ef4444", "▲"],
  ["ganusi", "Ganusi", "yoruba-street-talk-vol-1", "yoruba-street-talk", "Yoruba Street Slang (pending native review)", "Owner-submitted expression; exact meaning and spelling pending native-speaker verification.", "Pending verified usage example.", ["Ganu si"], ["yoruba", "pending-review"], "pending_native_review", "#8b5cf6", "◇"],

  // Indigenous & Regional Gems Vol. 1 (8)
  ["achalugo", "Achalugo", "igbo-regional-gems-vol-1", "igbo-expressions", "Igbo (pending native review)", "Celebrated Igbo honorific/compliment popularised in recent Nigerian cinema; exact regional nuance pending native verification.", "Pending verified usage example.", ["Achalugom"], ["igbo", "compliment", "pending-review"], "pending_native_review", "#eab308", "♛"],
  ["mbok", "Mbok", "igbo-regional-gems-vol-1", "other-regional", "Efik / Ibibio", "'Please' or an earnest polite appeal in Efik/Ibibio (pending final native dialect check).", "Mbok, don't capture me on the final question!", ["Mboook"], ["efik", "ibibio", "please", "regional"], "pending_native_review", "#14b8a6", "🙏"],
  ["alobam", "Alobam", "igbo-regional-gems-vol-1", "igbo-expressions", "Igbo / Street Slang (pending native review)", "Friendly term used between close friends/brothers (pending native-speaker verification).", "Pending verified usage example.", ["Aloba"], ["igbo", "friend", "pending-review"], "pending_native_review", "#3b82f6", "🤝"],
  ["tule", "Tule", "igbo-regional-gems-vol-1", "yoruba-street-talk", "Yoruba / Nigerian Slang (pending native review)", "Expression associated with letting loose / boldness; exact meaning pending native verification.", "Pending verified usage example.", ["Tu le"], ["banter", "pending-review"], "pending_native_review", "#f97316", "✦"],
  ["comot", "Comot", "igbo-regional-gems-vol-1", "pidgin-palace", "Nigerian Pidgin", "'Move away', 'Step aside', or 'Get out of there'.", "Comot road — coming through to #1!", ["Komot"], ["move", "step aside", "pidgin"], "editorial_verified", "#ef4444", "»"],
  ["sapa", "Sapa", "igbo-regional-gems-vol-1", "hustle-and-lifestyle", "Nigerian Pop Slang", "Humorous slang describing being broke or low on spending money.", "Before payday vs after payday: goodbye Sapa!", ["Sapa catch me"], ["wallet", "humor", "lifestyle"], "editorial_verified", "#64748b", "₦"],
  ["kundusi", "Kundusi", "igbo-regional-gems-vol-1", "other-regional", "Nigerian Pop Slang (pending native review)", "Owner-submitted Nigerian slang expression pending cultural and linguistic verification.", "Pending verified usage example.", ["Kundus"], ["slang", "pending-review"], "pending_native_review", "#a855f7", "◈"],
  ["atasa", "Atasa / Ataasa", "igbo-regional-gems-vol-1", "other-regional", "Nigerian Regional Slang (pending native review)", "Owner-submitted expression pending verified spelling, language attribution and definition.", "Pending verified usage example.", ["Ataasa"], ["regional", "pending-review"], "pending_native_review", "#ec4899", "◇"],
  ["sannu-da-zuwa", "Sannu da zuwa", "igbo-regional-gems-vol-1", "hausa-expressions", "Hausa (pending native review)", "Warm Hausa welcome greeting ('Welcome'); regional orthography and usage example pending native-speaker verification.", "Pending verified usage example.", ["Sanu da zuwa"], ["hausa", "welcome", "greeting", "pending-review"], "pending_native_review", "#10b981", "HC"],
  ["nagode", "Nagode", "igbo-regional-gems-vol-1", "hausa-expressions", "Hausa (pending native review)", "Hausa expression of gratitude ('Thank you'); tone and usage example pending native-speaker verification.", "Pending verified usage example.", ["Na gode"], ["hausa", "thanks", "gratitude", "pending-review"], "pending_native_review", "#eab308", "TH"],
  ["lafiya-lau", "Lafiya lau", "igbo-regional-gems-vol-1", "hausa-expressions", "Hausa (pending native review)", "Hausa expression meaning 'All is well / Very well'; usage example pending native-speaker verification.", "Pending verified usage example.", ["Lafiya qalau"], ["hausa", "peace", "well", "pending-review"], "pending_native_review", "#38bdf8", "OK"],
  ["madalla", "Madalla!", "igbo-regional-gems-vol-1", "hausa-expressions", "Hausa (pending native review)", "Hausa exclamation of approval ('Great! / Well done!'); usage example pending native-speaker verification.", "Pending verified usage example.", ["Masha Allah"], ["hausa", "hype", "approval", "pending-review"], "pending_native_review", "#f59e0b", "!!"],

  // Gen Z, Wahala & Friendly Roast (13)
  ["wahala", "Wahala", "genz-wahala-roast-vol-1", "wahala-collection", "Nigerian Pidgin", "Trouble, drama, or chaotic excitement.", "4-player knockout stage just got intense — wahala!", ["Wahala be like"], ["trouble", "drama", "classic"], "editorial_verified", "#ef4444", "!"],
  ["gbas-gbos", "Gbas gbos", "genz-wahala-roast-vol-1", "friendly-roast", "Nigerian Pop Slang", "Back-and-forth verbal exchange or rapid competitive trading of hits.", "Back-to-back captures — pure gbas gbos in Stage 2!", ["Gbas-gbos"], ["banter", "back-and-forth"], "editorial_verified", "#f97316", "⇄"],
  ["vawulence", "Vawulence", "genz-wahala-roast-vol-1", "friendly-roast", "Nigerian Internet Slang", "Playful chaos, mischievous teasing, or competitive spice.", "Woke up and chose Chase vawulence today.", ["Woke up and chose vawulence"], ["banter", "tease", "genz"], "editorial_verified", "#e11d48", "⚡"],
  ["ginger", "Ginger", "genz-wahala-roast-vol-1", "respect-and-hype", "Nigerian Slang", "Motivation, hype, energy boost, or encouragement.", "Send some ginger to the hot-seat player!", ["Ginger me"], ["hype", "energy", "motivate"], "editorial_verified", "#f59e0b", "🔥"],
  ["no-gree-for-anybody", "No gree for anybody", "genz-wahala-roast-vol-1", "respect-and-hype", "Nigerian Pidgin / Pop Slang", "Determined resolve not to back down or be intimidated.", "2026 tournament motto: no gree for anybody!", ["No gree"], ["determination", "confidence", "genz"], "editorial_verified", "#eab308", "✊"],
  ["go-warm-eba", "Go warm eba", "genz-wahala-roast-vol-1", "friendly-roast", "Nigerian Banter Slang", "Humorous dismissal telling a boastful rival to go take a seat.", "Zero points in the Final? Abeg go warm eba!", ["Warm eba"], ["roast", "banter", "food"], "pending_native_review", "#f97316", "🍲"],
  ["lapo-baby", "Lapo baby", "genz-wahala-roast-vol-1", "gen-z-naija", "Nigerian 2025/2026 Slang (pending native review)", "Recent Nigerian pop-culture slang; exact context and usage pending editorial verification.", "Pending verified usage example.", ["Lapo"], ["genz", "pending-review"], "pending_native_review", "#ec4899", "✦"],
  ["sope-purrr", "Sope Purrr", "genz-wahala-roast-vol-1", "gen-z-naija", "Mixed Yoruba/English Slang (pending native review)", "Recent celebratory exclamation; verified cultural definition pending native-speaker review.", "Pending verified usage example.", ["Sope Purr"], ["genz", "celebration", "pending-review"], "pending_native_review", "#a855f7", "✧"],
  ["chakam", "Chakam", "genz-wahala-roast-vol-1", "gen-z-naija", "Nigerian Pop Slang (pending native review)", "Playful 'spotted you / caught on camera' slang; exact attribution pending verification.", "Pending verified usage example.", ["Chakamm"], ["genz", "spotted", "pending-review"], "pending_native_review", "#06b6d4", "👁"],
  ["gadus", "Gadus", "genz-wahala-roast-vol-1", "gen-z-naija", "Nigerian Pop Slang (pending native review)", "Owner-submitted Nigerian slang pending verified meaning and usage.", "Pending verified usage example.", ["Gaduss"], ["genz", "pending-review"], "pending_native_review", "#3b82f6", "◈"],
  ["involve-me", "Involve me", "genz-wahala-roast-vol-1", "gen-z-naija", "Nigerian Pop Slang", "'Count me in / Don't leave me out of the fun or gift!'", "Tournament opening tonight? Involve me!", ["Involve me abeg"], ["join", "invite", "hype"], "editorial_verified", "#10b981", "+"],
  ["everywhere-go-first-blurr", "Everywhere Go First Blurr", "genz-wahala-roast-vol-1", "wahala-collection", "Nigerian Pop Slang (pending native review)", "Humorous exaggeration for shock or dizziness after an unexpected turn; pending verification.", "Pending verified usage example.", ["Everywhere blurr"], ["shock", "blur", "pending-review"], "pending_native_review", "#8b5cf6", "◎"],
  ["aura", "Aura", "genz-wahala-roast-vol-1", "gen-z-naija", "Global / Nigerian Gen Z Slang", "Charisma, effortless cool, or commanding presence.", "Winning without losing a single misdirection — +1000 aura.", ["Pure aura"], ["cool", "presence", "genz"], "editorial_verified", "#eab308", "☼"],

  // Hustle, Banter & Friendship Vol. 1 (8 verified)
  ["soft-life", "Soft life", "football-hustle-love-vol-1", "hustle-and-lifestyle", "Nigerian Lifestyle Slang", "Comfortable, stress-free living earned with ease.", "Victory secured early — soft life unlocked.", ["Softlife"], ["lifestyle", "chill", "comfort"], "editorial_verified", "#f59e0b", "SL"],
  ["japa", "Japa", "football-hustle-love-vol-1", "hustle-and-lifestyle", "Yoruba origin / Nigerian Slang", "To flee swiftly, escape trouble, or relocate abroad.", "Saw two chasers predicting me and had to japa cleanly.", ["Japa mood"], ["escape", "travel", "yoruba"], "editorial_verified", "#38bdf8", "JP"],
  ["packaging", "Packaging", "football-hustle-love-vol-1", "hustle-and-lifestyle", "Nigerian Pop Slang", "Presentation, style, confidence, or clever bluffing.", "All that hot-seat packaging still couldn't fool Chaser B!", ["Pure packaging"], ["style", "presentation", "banter"], "editorial_verified", "#ec4899", "PK"],
  ["top-bins", "Top Bins!", "football-hustle-love-vol-1", "football-banter", "Nigerian Football Banter", "An unstoppable top-corner finish or pinpoint winning play.", "Top-right zone past the keeper — absolute top bins!", ["Top corner", "Banger"], ["football", "goal", "penalty", "banter"], "editorial_verified", "#22c55e", "TB"],
  ["clean-sheet", "Clean Sheet!", "football-hustle-love-vol-1", "football-banter", "Nigerian Football Banter", "Flawless defence without conceding a single goal or capture.", "Zero captures all stage — clean sheet mentality!", ["No goals conceded"], ["football", "defense", "keeper", "banter"], "editorial_verified", "#10b981", "CS"],
  ["offside-banter", "Offside!", "football-hustle-love-vol-1", "football-banter", "Nigerian Football Banter", "Calling out a wild guess, premature brag, or bold bluff.", "Celebrating before the final reveal? That's offside!", ["VAR check"], ["football", "banter", "tease", "var"], "editorial_verified", "#ef4444", "OF"],
  ["hustle-pays", "Hustle Pays", "football-hustle-love-vol-1", "hustle-and-lifestyle", "Nigerian English", "Steady discipline and grind turning into real results.", "Climbed from Level 1 to Level 30 — hustle pays!", ["Grind", "Work hard"], ["hustle", "motivation", "success"], "editorial_verified", "#eab308", "HP"],
  ["clan-family", "Clan Family", "football-hustle-love-vol-1", "love-and-friendship", "English / TRC Community", "Warm salute celebrating loyal TRC community bonds.", "Win or lose, we back each other — Clan Family!", ["Remnant family", "Crew"], ["friendship", "love", "community", "clan"], "editorial_verified", "#f43f5e", "CF"],

  // TRC Gold Crown Collector Pack (5 verified + 1 pending native review)
  ["trc-crown-mvp", "Obsidian Crown", "trc-gold-limited-ed", "premium-limited-editions", "English / TRC Collector", "Collector Obsidian Gold emblem saluting the match MVP.", "Clean sweep in the Final — Obsidian Crown earned!", ["Crown MVP"], ["gold", "crown", "limited", "mvp"], "editorial_verified", "#fbbf24", "CR"],
  ["trc-grand-champion", "Grand Champion", "trc-gold-limited-ed", "premium-limited-editions", "English / TRC Collector", "Prestigious collector badge for tournament and stage winners.", "Undisputed Grand Champion of tonight's Arena!", ["Champ"], ["champion", "trophy", "limited", "gold"], "editorial_verified", "#f59e0b", "GC"],
  ["trc-hot-seat-king", "Hot-Seat Royalty", "trc-gold-limited-ed", "premium-limited-editions", "English / TRC Collector", "Celebrating calm dominance and clever misdirections from the hot seat.", "Seven straight questions without a capture — Hot-Seat Royalty!", ["Hot Seat"], ["chase", "hot-seat", "limited", "gold"], "editorial_verified", "#eab308", "HS"],
  ["trc-clutch-legend", "Clutch Legend", "trc-gold-limited-ed", "premium-limited-editions", "English / TRC Collector", "For last-second tie-breakers, sudden-death wins, and decisive reads.", "Won sudden death by one point — pure Clutch Legend!", ["Clutch"], ["clutch", "sudden-death", "limited", "gold"], "editorial_verified", "#fb923c", "CL"],
  ["trc-unbeaten-streak", "Unbeaten Streak", "trc-gold-limited-ed", "premium-limited-editions", "English / TRC Collector", "Honouring a blazing competitive win streak across ranked matches.", "Five ranked wins back-to-back — Unbeaten Streak!", ["Win Streak"], ["streak", "unbeaten", "limited", "gold"], "editorial_verified", "#fcd34d", "US"],
  ["hoh-body", "HOH body", "trc-gold-limited-ed", "premium-limited-editions", "Nigerian Pop Slang (pending native review)", "Pop-culture Head-of-House confidence vibe; full usage context pending review.", "Pending verified usage example.", ["HOH"], ["hoh", "limited", "pending-review"], "pending_native_review", "#fbbf24", "HH"],
];

export const STICKER_ITEMS_SEED: ReadonlyArray<StickerItemSeed> = RAW_STICKERS.map(
  ([
    slug,
    phrase,
    packSlug,
    categorySlug,
    language,
    meaning,
    exampleUsage,
    variantSpellings,
    searchTags,
    culturalVerificationStatus,
    accentHex,
    glyph,
  ]) => ({
    slug,
    phrase,
    assetUrl: `/stickers/trc/${slug}.svg`,
    meaning,
    exampleUsage,
    language,
    regionalOrigin:
      culturalVerificationStatus === "editorial_verified" ? "Nigeria" : null,
    variantSpellings,
    searchTags,
    categorySlug,
    packSlug,
    moderationClass: "all_ages",
    culturalVerificationStatus,
    sourceNotes:
      "TRC Nigerian Expression Catalogue (custom-illustrated original asset; cultural review tracked).",
    licenceInfo: "Original TRC Illustration (Proprietary TRC Rights)",
    approvalStatus:
      culturalVerificationStatus === "editorial_verified" ? "approved" : "in_review",
    version: 2,
    accentHex,
    glyph,
  }),
);

export const SIMPLE_GIFT_CATALOG_SEED: ReadonlyArray<SimpleGiftCatalogSeed> = [
  { slug: "star", title: "Rising Star", description: "Bright appreciation star for standout plays.", priceTrc: 20, assetUrl: "/gifts/trc/star.svg", sortOrder: 1, accentHex: "#facc15", glyph: "★" },
  { slug: "fire", title: "Pure Fire", description: "Celebrate a scorching winning streak.", priceTrc: 30, assetUrl: "/gifts/trc/fire.svg", sortOrder: 2, accentHex: "#f97316", glyph: "🔥" },
  { slug: "handshake", title: "Respect Handshake", description: "True sportsmanship between rivals.", priceTrc: 40, assetUrl: "/gifts/trc/handshake.svg", sortOrder: 3, accentHex: "#38bdf8", glyph: "🤝" },
  { slug: "football", title: "Super Striker", description: "Clinical goal-scorer energy in the Arena.", priceTrc: 50, assetUrl: "/gifts/trc/football.svg", sortOrder: 4, accentHex: "#22c55e", glyph: "⚽" },
  { slug: "suya", title: "Spicy Suya", description: "Hot yaji appreciation platter.", priceTrc: 75, assetUrl: "/gifts/trc/suya.svg", sortOrder: 5, accentHex: "#ef4444", glyph: "🍢" },
  { slug: "jollof", title: "Party Jollof", description: "Smoky party jollof — top-tier honour.", priceTrc: 100, assetUrl: "/gifts/trc/jollof.svg", sortOrder: 6, accentHex: "#ea580c", glyph: "🍲" },
  { slug: "talking-drum", title: "Talking Drum", description: "Gangan drum salute for memorable moments.", priceTrc: 120, assetUrl: "/gifts/trc/talking-drum.svg", sortOrder: 7, accentHex: "#eab308", glyph: "🥁" },
  { slug: "friendship", title: "Friendship Seal", description: "Celebrate loyal clan friendship.", priceTrc: 150, assetUrl: "/gifts/trc/friendship.svg", sortOrder: 8, accentHex: "#ec4899", glyph: "💛" },
  { slug: "appreciation", title: "Gratitude Emblem", description: "Heartfelt appreciation from the community.", priceTrc: 200, assetUrl: "/gifts/trc/appreciation.svg", sortOrder: 9, accentHex: "#a855f7", glyph: "✨" },
  { slug: "celebration", title: "Celebration Banner", description: "Cheers for major victories and milestones.", priceTrc: 250, assetUrl: "/gifts/trc/celebration.svg", sortOrder: 10, accentHex: "#10b981", glyph: "🎉" },
  { slug: "trophy", title: "Champion Trophy", description: "Gold cup for undisputed champions.", priceTrc: 350, assetUrl: "/gifts/trc/trophy.svg", sortOrder: 11, accentHex: "#f59e0b", glyph: "🏆" },
  { slug: "crown", title: "Obsidian Crown", description: "Sovereign crown appreciation gift.", priceTrc: 500, assetUrl: "/gifts/trc/crown.svg", sortOrder: 12, accentHex: "#fbbf24", glyph: "👑" },
];

/**
 * Tier-4 "Apex" gifts that pair with the universal gift engine apex scenes (`src/lib/gift-engine/apex`).
 * Mirrors `supabase/migrations/20261330_trc_tier4_apex_gifts.sql` (applied to live).
 * Kept separate from SIMPLE_GIFT_CATALOG_SEED so the 12 launch gifts remain unchanged.
 */
export const APEX_GIFT_CATALOG_SEED: ReadonlyArray<SimpleGiftCatalogSeed> = [
  { slug: "panda", title: "Bamboo Royal", description: "Studio giant panda in a royal gold collar with emerald jade bamboo. Apex gift.", priceTrc: 5000, assetUrl: "/gift-stage/gifts/tier4/panda-animal.webp", sortOrder: 13, accentHex: "#f5c84c", glyph: "🐼" },
  { slug: "dolphin", title: "Celestial Dolphin", description: "Silver-blue dolphin breaching through luminous crystal water ribbons. Apex gift.", priceTrc: 7500, assetUrl: "/gift-stage/gifts/tier4/dolphin-animal.webp", sortOrder: 14, accentHex: "#22d3ee", glyph: "🐬" },
  { slug: "komodo-dragon", title: "Komodo Sovereign", description: "Armoured emerald-obsidian Komodo dragon with a golden crest. Apex gift.", priceTrc: 10000, assetUrl: "/gift-stage/gifts/tier4/komodo-dragon-animal.webp", sortOrder: 15, accentHex: "#10b981", glyph: "🦎" },
  { slug: "polar-bear", title: "Frost Monarch", description: "Roaring arctic polar bear shattering crystal ice with a silver salmon. Apex gift.", priceTrc: 12500, assetUrl: "/gift-stage/gifts/tier4/polar-bear-animal.webp", sortOrder: 16, accentHex: "#38bdf8", glyph: "🐻‍❄️" },
  { slug: "black-jaguar", title: "Obsidian Jaguar", description: "Melanistic black jaguar mid-pounce with gilded emerald rim light. Apex gift.", priceTrc: 15000, assetUrl: "/gift-stage/gifts/tier4/black-jaguar-animal.webp", sortOrder: 17, accentHex: "#d4af37", glyph: "🐆" },
];

