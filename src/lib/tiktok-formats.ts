export type TikTokFormatId =
  | "follow_for_follow"
  | "rep_box_battles"
  | "pop_the_balloon"
  | "quiz_trivia"
  | "hot_seat_debate"
  | "talent_showcase"
  | "king_of_the_box"
  | "spin_and_giveaway"
  | "prayer_welfare_circle";

export interface TikTokFormatSpec {
  id: TikTokFormatId;
  name: string;
  shortLabel: string;
  category:
    | "Growth & Mutuals"
    | "Multi-Guest Box Arena"
    | "Viral Social Show"
    | "Trivia & Knowledge"
    | "Audience Jury"
    | "Talent & Mic"
    | "PK & Elimination"
    | "Wheel & Rewards"
    | "Community & Faith";
  tagline: string;
  description: string;
  toolsUnlocked: string[];
  accentClass: string;
}

export const TIKTOK_LIVE_FORMATS: TikTokFormatSpec[] = [
  {
    id: "follow_for_follow",
    name: "Follow-for-Follow (F4F) & Grow Train",
    shortLabel: "Follow-4-Follow",
    category: "Growth & Mutuals",
    tagline: "Mutual follow train to help creators hit 1K LIVE & grow fast",
    description:
      "Members join the live Follow-for-Follow train with their @handle and follower goal (e.g. Road to 1,000 for LIVE access) so everyone in the room can follow back in one tap.",
    toolsUnlocked: [
      "Live F4F Mutual Train Roster",
      "Road-to-1K Creator Goal Filter",
      "1-Tap TikTok Follow & Mutual Counter",
    ],
    accentClass: "border-emerald-400/40 bg-emerald-500/15 text-emerald-200",
  },
  {
    id: "rep_box_battles",
    name: "State, Country, Church & Rep Box Battles",
    shortLabel: "Rep Box Battles",
    category: "Multi-Guest Box Arena",
    tagline: "Structured multi-guest tournaments with contestant Q&A spotlights",
    description:
      "Host State-vs-State, UK-vs-Naija-vs-Canada Diaspora, Church/Choir, or Team Box Battles with pre-registration, 3–5 spotlight Q&A profiles, flyers, and live voting.",
    toolsUnlocked: [
      "Contestant Application & Q&A Spotlight Cards",
      "Live Audience Voting Leaderboard",
      "9:16 Shareable Box Battle Flyer Studio",
    ],
    accentClass: "border-amber-400/45 bg-amber-500/15 text-amber-200",
  },
  {
    id: "pop_the_balloon",
    name: "Pop the Balloon / Shoot Your Shot Matchbox",
    shortLabel: "Pop the Balloon",
    category: "Viral Social Show",
    tagline: "Viral UK/Naija diaspora dating & vibe-check box panel",
    description:
      "Run live 'Pop the Balloon or Find Love / Vibe Check' panels where box guests keep or pop their red balloons and the audience votes Keep vs Pop in real time.",
    toolsUnlocked: [
      "Interactive 8-Box Red Balloon Panel",
      "Audience Keep 🎈 vs Pop 💥 Live Meter",
      "Hot-Seat Contestant Queue",
    ],
    accentClass: "border-rose-400/45 bg-rose-500/15 text-rose-200",
  },
  {
    id: "quiz_trivia",
    name: "Bible Quiz, Culture Slang & General Trivia",
    shortLabel: "Quiz & Trivia",
    category: "Trivia & Knowledge",
    tagline: "Fast-paced Scripture, Naija/UK culture & general knowledge quizzes",
    description:
      "Launch ready-made or custom multiple-choice quizzes where viewers lock in answers live, reveal fun facts, and climb the automated quiz scoreboard.",
    toolsUnlocked: [
      "1-Click Bible & General Knowledge Packs",
      "Live Question Lock / Answer Reveal Controls",
      "Automated Cumulative Quiz Scoreboard",
    ],
    accentClass: "border-sky-400/45 bg-sky-500/15 text-sky-200",
  },
  {
    id: "hot_seat_debate",
    name: "Hot Seat Debate, Courtroom & Tug-of-War",
    shortLabel: "Debate & Jury",
    category: "Audience Jury",
    tagline: "Polarizing topics where the live audience acts as the jury",
    description:
      "Put a spicy cultural, relationship, or sports motion on the floor and let viewers vote Side A vs Side B on a live tug-of-war bar.",
    toolsUnlocked: [
      "Live Motion Banner & Two-Side Tug-of-War Poll",
      "Real-Time Percentage Jury Bar",
      "Speaker Queue & Topic Archive",
    ],
    accentClass: "border-purple-400/45 bg-purple-500/15 text-purple-200",
  },
  {
    id: "talent_showcase",
    name: "Talent Show, Akewi, Sing-Off & Open Mic",
    shortLabel: "Talent & Open Mic",
    category: "Talent & Mic",
    tagline: "Live vocals, Yoruba Akewi, comedy, rap & dance auditions",
    description:
      "Accept performer sign-ups and let viewers rate each box performance so top-rated talents advance to the grand finale.",
    toolsUnlocked: [
      "Audition Sign-Up & Box Lineup",
      "Audience Crowd-Pleaser Voting",
      "Champion Spotlight Crown",
    ],
    accentClass: "border-pink-400/45 bg-pink-500/15 text-pink-200",
  },
  {
    id: "king_of_the_box",
    name: "King / Queen of the Box & PK Survival",
    shortLabel: "King of the Box",
    category: "PK & Elimination",
    tagline: "Defend the throne round after round against challengers",
    description:
      "Track who holds the Box Throne, count consecutive round wins, and manage incoming challengers with TV Stage sound effects.",
    toolsUnlocked: [
      "Live Throne Streak Counter",
      "Challenger Queue & Round Timer",
      "TV Stage Horn / Applause Soundboard",
    ],
    accentClass: "border-orange-400/45 bg-orange-500/15 text-orange-200",
  },
  {
    id: "spin_and_giveaway",
    name: "Spin-the-Wheel, Mystery Box & Flash Drops",
    shortLabel: "Spin & Giveaways",
    category: "Wheel & Rewards",
    tagline: "Custom prize/dare wheel spins and instant community giveaways",
    description:
      "Use the animated Spin-the-Wheel stage for mystery dares, shoutouts, or community reward drops during high-energy streams.",
    toolsUnlocked: [
      "Animated Spin-the-Wheel Stage",
      "Custom Prize & Challenge Slices",
      "Winner Callout Display",
    ],
    accentClass: "border-yellow-400/45 bg-yellow-500/15 text-yellow-200",
  },
  {
    id: "prayer_welfare_circle",
    name: "Prayer Altar, Testimony & Welfare Check-In",
    shortLabel: "Prayer & Welfare",
    category: "Community & Faith",
    tagline: "Midnight prayer watches, testimonies & family encouragement",
    description:
      "Hold uplifting community check-ins, share testimonies, and rally encouragement for members across Nigeria and the diaspora.",
    toolsUnlocked: [
      "Community Testimony & Check-In Feed",
      "Moderator Encouragement Pinning",
      "Member Solidarity Directory",
    ],
    accentClass: "border-teal-400/45 bg-teal-500/15 text-teal-200",
  },
];

export const DEFAULT_HOST_FORMATS: TikTokFormatId[] = [
  "rep_box_battles",
  "quiz_trivia",
  "follow_for_follow",
  "spin_and_giveaway",
];

export function getFormatSpec(id: string): TikTokFormatSpec | undefined {
  return TIKTOK_LIVE_FORMATS.find((f) => f.id === id);
}
