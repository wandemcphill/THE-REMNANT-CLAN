/**
 * Canonical 54-card Nigerian Whot Deck Catalogue & Card Appearance Theme Metadata.
 * Single source of truth for both game logic and 3D card rendering.
 */

export type WhotShape = 'ball' | 'angle' | 'cross' | 'carpet' | 'star' | 'whot';
export type PlayableShape = Exclude<WhotShape, 'whot'>;

export interface WhotCard {
  readonly id: string;
  readonly shape: WhotShape;
  readonly number: number;
  readonly isWhot: boolean;
  /** Traditional scoring value (Star cards count double in classic Whot scoring). */
  readonly basePointValue: number;
  readonly starDoubleValue: number;
}

export type CardThemeId =
  | 'classic_nigerian'
  | 'trc_royal'
  | 'lagos_festival'
  | 'heritage_textile';

export interface CardThemeSpec {
  readonly id: CardThemeId;
  readonly name: string;
  readonly shortLabel: string;
  readonly isDefault: boolean;
  readonly description: string;
  readonly faceBackground: string;
  readonly faceInkPrimary: string;
  readonly faceInkSecondary: string;
  readonly backPrimary: string;
  readonly backAccent: string;
  readonly borderAccent: string;
  readonly whotInk: string;
  readonly finishRoughness: number;
  readonly finishClearcoat: number;
}

export const PLAYABLE_SHAPES: readonly PlayableShape[] = [
  'ball',
  'angle',
  'cross',
  'carpet',
  'star',
];

export const SHAPE_LABELS: Readonly<Record<WhotShape, { nigerian: string; geometric: string }>> = {
  ball: { nigerian: 'Ball', geometric: 'Circle' },
  angle: { nigerian: 'Angle', geometric: 'Triangle' },
  cross: { nigerian: 'Cross', geometric: 'Cross' },
  carpet: { nigerian: 'Carpet', geometric: 'Square' },
  star: { nigerian: 'Star', geometric: 'Star' },
  whot: { nigerian: 'WHOT', geometric: 'Wild 20' },
};

/** Exact canonical 54-card Nigerian Whot deck composition. */
export const CANONICAL_DECK_COMPOSITION: Readonly<Record<WhotShape, readonly number[]>> = {
  ball: [1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 13, 14], // 12 cards
  angle: [1, 2, 3, 4, 5, 7, 8, 10, 11, 12, 13, 14], // 12 cards
  cross: [1, 2, 3, 5, 7, 10, 11, 13, 14], // 9 cards
  carpet: [1, 2, 3, 5, 7, 10, 11, 13, 14], // 9 cards
  star: [1, 2, 3, 4, 5, 7, 8], // 7 cards
  whot: [20, 20, 20, 20, 20], // 5 cards
};

export function createCanonicalWhotDeck(): readonly WhotCard[] {
  const cards: WhotCard[] = [];

  for (const shape of PLAYABLE_SHAPES) {
    const numbers = CANONICAL_DECK_COMPOSITION[shape];
    for (const num of numbers) {
      cards.push({
        id: `${shape}_${num}_01`,
        shape,
        number: num,
        isWhot: false,
        basePointValue: num,
        starDoubleValue: shape === 'star' ? num * 2 : num,
      });
    }
  }

  CANONICAL_DECK_COMPOSITION.whot.forEach((num, idx) => {
    const serial = String(idx + 1).padStart(2, '0');
    cards.push({
      id: `whot_${serial}`,
      shape: 'whot',
      number: num,
      isWhot: true,
      basePointValue: 20,
      starDoubleValue: 20,
    });
  });

  return Object.freeze(cards);
}

export const CANONICAL_WHOT_DECK: readonly WhotCard[] = createCanonicalWhotDeck();

export const CARD_BY_ID: ReadonlyMap<string, WhotCard> = new Map(
  CANONICAL_WHOT_DECK.map((c) => [c.id, c])
);

export const VALID_CARD_NUMBERS: ReadonlySet<number> = new Set(
  CANONICAL_WHOT_DECK.map((c) => c.number)
);

/**
 * The 4 selectable card appearance themes.
 * Classic Nigerian Whot is always first and selected by default.
 * Visual theme NEVER alters card ID, shape, number, legality, or game outcome.
 */
export const CARD_THEMES: readonly CardThemeSpec[] = [
  {
    id: 'classic_nigerian',
    name: 'Classic Nigerian Whot',
    shortLabel: 'Classic',
    isDefault: true,
    description:
      'Authentic warm-ivory card face with deep maroon-burgundy Nigerian Whot symbols, traditional corner pips, and classic burgundy-cream Whot back.',
    faceBackground: '#F7F1E1',
    faceInkPrimary: '#5B111C',
    faceInkSecondary: '#7A1B2A',
    backPrimary: '#5B111C',
    backAccent: '#F3E5C8',
    borderAccent: '#6E1826',
    whotInk: '#5B111C',
    finishRoughness: 0.42,
    finishClearcoat: 0.18,
  },
  {
    id: 'trc_royal',
    name: 'TRC Royal Whot',
    shortLabel: 'TRC Royal',
    isDefault: false,
    description:
      'Traditional Whot ivory face elevated with restrained Royal Gold filigree borders and a sculpted WHOT ARENA crest back.',
    faceBackground: '#FAF6EC',
    faceInkPrimary: '#4A0F1D',
    faceInkSecondary: '#B3841A',
    backPrimary: '#1A1318',
    backAccent: '#F5C542',
    borderAccent: '#D4A52B',
    whotInk: '#9E7110',
    finishRoughness: 0.28,
    finishClearcoat: 0.48,
  },
  {
    id: 'lagos_festival',
    name: 'Lagos Festival Whot',
    shortLabel: 'Lagos Festival',
    isDefault: false,
    description:
      'Celebratory Nigerian edition keeping classic readable symbols with restrained coral-flame and golden festive geometric corner accents.',
    faceBackground: '#FFF9F0',
    faceInkPrimary: '#691423',
    faceInkSecondary: '#D94326',
    backPrimary: '#8C2118',
    backAccent: '#F5C542',
    borderAccent: '#FF4D2E',
    whotInk: '#C43219',
    finishRoughness: 0.34,
    finishClearcoat: 0.36,
  },
  {
    id: 'heritage_textile',
    name: 'Heritage Textile Whot',
    shortLabel: 'Heritage Textile',
    isDefault: false,
    description:
      'Woven Aso-oke and Adire indigo inspired border framing with warm bronze trim over clean parchment card faces.',
    faceBackground: '#F5EFE2',
    faceInkPrimary: '#1E2D52',
    faceInkSecondary: '#9B6B2F',
    backPrimary: '#1B2848',
    backAccent: '#D1A054',
    borderAccent: '#8C5E2A',
    whotInk: '#1E2D52',
    finishRoughness: 0.56,
    finishClearcoat: 0.14,
  },
];

export function getCardTheme(id: CardThemeId): CardThemeSpec {
  return CARD_THEMES.find((t) => t.id === id) ?? CARD_THEMES[0];
}
