/**
 * Authentic Nigerian Street Slang & Pidgin Voice-Over Catalogue for Tier 3 Meme Gifts.
 * Mixes Nigerian Pidgin, Yoruba, Igbo, and Hausa hype shoutouts with locally bundled
 * en-NG studio-mastered MP3 voice clips (zero runtime external API dependency).
 */

export type Tier3GiftId = 'crown' | 'trophy' | 'celebration' | 'jollof';

export interface PidginVoiceClip {
  id: string;
  giftId: Tier3GiftId | 'combo';
  assetPath: string;
  caption: string;
  spokenText: string;
  languageTag: string;
  persona: 'Lagos Hypeman' | 'Naija Hype Queen';
  reactionSfx: 'airhorn-cheer' | 'gangan-spray' | 'stadium-roar' | 'sizzle-fanfare';
}

export const TIER3_GIFT_IDS: readonly Tier3GiftId[] = [
  'crown',
  'trophy',
  'celebration',
  'jollof',
] as const;

export function isTier3GiftId(giftId: string): giftId is Tier3GiftId {
  return (TIER3_GIFT_IDS as readonly string[]).includes(giftId);
}

export const PIDGIN_VOICE_CLIPS: readonly PidginVoiceClip[] = [
  // Crown — Royal Crown Rain
  {
    id: 'crown-1',
    giftId: 'crown',
    assetPath: '/gift-engine/voices/crown-1.mp3',
    caption: 'Igweeee! E choke! Royal crown don land — bow to the Odogwu!',
    spokenText: 'Igwe! E choke! Royal crown don land! Bow to the Odogwu!',
    languageTag: 'Igbo · Pidgin',
    persona: 'Lagos Hypeman',
    reactionSfx: 'airhorn-cheer',
  },
  {
    id: 'crown-2',
    giftId: 'crown',
    assetPath: '/gift-engine/voices/crown-2.mp3',
    caption: 'Oga Nla! Everywhere don scatter — heavy doings!',
    spokenText: 'Oga Nla! Everywhere don scatter! Heavy doings!',
    languageTag: 'Yoruba · Pidgin',
    persona: 'Naija Hype Queen',
    reactionSfx: 'airhorn-cheer',
  },
  {
    id: 'crown-3',
    giftId: 'crown',
    assetPath: '/gift-engine/voices/crown-3.mp3',
    caption: 'Chineke meh! Crown rain — levels don change forever!',
    spokenText: 'Chineke meh! Crown rain! Levels don change forever!',
    languageTag: 'Igbo · Pidgin',
    persona: 'Lagos Hypeman',
    reactionSfx: 'airhorn-cheer',
  },

  // Trophy — Champion Cup
  {
    id: 'trophy-1',
    giftId: 'trophy',
    assetPath: '/gift-engine/voices/trophy-1.mp3',
    caption: 'Champion don land! No gree for anybody — pure doings!',
    spokenText: 'Champion don land! No gree for anybody! Pure doings!',
    languageTag: 'Pidgin',
    persona: 'Lagos Hypeman',
    reactionSfx: 'stadium-roar',
  },
  {
    id: 'trophy-2',
    giftId: 'trophy',
    assetPath: '/gift-engine/voices/trophy-2.mp3',
    caption: 'Gaskiya ne! Odogwu carry trophy — everybody collect!',
    spokenText: 'Gaskiya ne! Odogwu carry trophy! Everybody collect!',
    languageTag: 'Hausa · Igbo · Pidgin',
    persona: 'Naija Hype Queen',
    reactionSfx: 'stadium-roar',
  },
  {
    id: 'trophy-3',
    giftId: 'trophy',
    assetPath: '/gift-engine/voices/trophy-3.mp3',
    caption: 'Omo! Agba baller! Bring the cup home sharp sharp!',
    spokenText: 'Omo! Agba baller! Bring the cup home sharp sharp!',
    languageTag: 'Yoruba · Pidgin',
    persona: 'Lagos Hypeman',
    reactionSfx: 'stadium-roar',
  },

  // Celebration — Owambe Spray Shower
  {
    id: 'celebration-1',
    giftId: 'celebration',
    assetPath: '/gift-engine/voices/celebration-1.mp3',
    caption: 'Owambe mode! O por gan! Spray am well well!',
    spokenText: 'Owambe mode! O por gan! Spray am well well!',
    languageTag: 'Yoruba · Pidgin',
    persona: 'Lagos Hypeman',
    reactionSfx: 'gangan-spray',
  },
  {
    id: 'celebration-2',
    giftId: 'celebration',
    assetPath: '/gift-engine/voices/celebration-2.mp3',
    caption: 'Turn up the Gangan! Money dey rain — we move!',
    spokenText: 'Turn up the Gangan! Money dey rain! We move!',
    languageTag: 'Yoruba · Pidgin',
    persona: 'Naija Hype Queen',
    reactionSfx: 'gangan-spray',
  },
  {
    id: 'celebration-3',
    giftId: 'celebration',
    assetPath: '/gift-engine/voices/celebration-3.mp3',
    caption: 'E choke! Heavy spray season — dem don cash out!',
    spokenText: 'E choke! Heavy spray season! Dem don cash out!',
    languageTag: 'Pidgin',
    persona: 'Lagos Hypeman',
    reactionSfx: 'gangan-spray',
  },

  // Jollof — Party Jollof Pot
  {
    id: 'jollof-1',
    giftId: 'jollof',
    assetPath: '/gift-engine/voices/jollof-1.mp3',
    caption: 'Smoky Party Jollof! O dun gan — come chop life!',
    spokenText: 'Smoky Party Jollof! O dun gan! Come chop life!',
    languageTag: 'Yoruba · Pidgin',
    persona: 'Naija Hype Queen',
    reactionSfx: 'sizzle-fanfare',
  },
  {
    id: 'jollof-2',
    giftId: 'jollof',
    assetPath: '/gift-engine/voices/jollof-2.mp3',
    caption: 'Wetin be this aroma?! Firewood Jollof don ready — Dadi sosai!',
    spokenText: 'Wetin be this aroma? Firewood Jollof don ready! Dadi sosai!',
    languageTag: 'Hausa · Pidgin',
    persona: 'Lagos Hypeman',
    reactionSfx: 'sizzle-fanfare',
  },
  {
    id: 'jollof-3',
    giftId: 'jollof',
    assetPath: '/gift-engine/voices/jollof-3.mp3',
    caption: 'Party Jollof level 100! Abeg cut soap for me!',
    spokenText: 'Party Jollof level one hundred! Abeg cut soap for me!',
    languageTag: 'Pidgin',
    persona: 'Lagos Hypeman',
    reactionSfx: 'sizzle-fanfare',
  },

  // Combo Escalation Hype Clips
  {
    id: 'combo-x2',
    giftId: 'combo',
    assetPath: '/gift-engine/voices/combo-x2.mp3',
    caption: '×2 Double doings! E choke — no shaking!',
    spokenText: 'Double doings! E choke! No shaking!',
    languageTag: 'Pidgin',
    persona: 'Lagos Hypeman',
    reactionSfx: 'airhorn-cheer',
  },
  {
    id: 'combo-x3',
    giftId: 'combo',
    assetPath: '/gift-engine/voices/combo-x3.mp3',
    caption: '×3 Triple combo! Wahala be like bicycle — stage don scatter!',
    spokenText: 'Triple combo! Wahala be like bicycle! Everywhere don burst!',
    languageTag: 'Pidgin · Yoruba',
    persona: 'Naija Hype Queen',
    reactionSfx: 'airhorn-cheer',
  },
  {
    id: 'combo-x4',
    giftId: 'combo',
    assetPath: '/gift-engine/voices/combo-x4.mp3',
    caption: '×4 Heavy doings! Oga send alert — e choke!',
    spokenText: 'Chai! Four times doings! Oga send alert!',
    languageTag: 'Pidgin',
    persona: 'Lagos Hypeman',
    reactionSfx: 'airhorn-cheer',
  },
  {
    id: 'combo-mega',
    giftId: 'combo',
    assetPath: '/gift-engine/voices/combo-mega.mp3',
    caption: 'MEGA COMBO! Steeze 100% — Igweeee!',
    spokenText: 'Omo! Mega combo! Steeze one hundred percent! Igwe!',
    languageTag: 'Pidgin · Igbo',
    persona: 'Lagos Hypeman',
    reactionSfx: 'airhorn-cheer',
  },
];

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return Math.abs(h);
}

/**
 * Deterministically selects an authentic Nigerian street slang voice-over clip
 * for a Tier 3 gift event (using escalating combo hype clips on comboIndex >= 2
 * and rotating per-gift Pidgin/Yoruba/Igbo/Hausa shoutouts on single hits).
 */
export function selectTier3VoiceClip(
  giftId: string,
  comboIndex = 1,
  seedKey = ''
): PidginVoiceClip | null {
  if (!isTier3GiftId(giftId)) return null;

  if (comboIndex >= 2) {
    const comboId =
      comboIndex === 2
        ? 'combo-x2'
        : comboIndex === 3
        ? 'combo-x3'
        : comboIndex === 4
        ? 'combo-x4'
        : 'combo-mega';
    const found = PIDGIN_VOICE_CLIPS.find((c) => c.id === comboId);
    if (found) return found;
  }

  const pool = PIDGIN_VOICE_CLIPS.filter((c) => c.giftId === giftId);
  if (pool.length === 0) return null;

  const idx = seedKey ? hashString(seedKey) % pool.length : 0;
  return pool[idx];
}

