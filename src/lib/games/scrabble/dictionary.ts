import englishWords from 'an-array-of-english-words' with { type: 'json' };
import type { DictionaryExtensionPack, IDictionaryAdapter } from './types';

/**
 * Curated optional Nigerian/West African English extension pack.
 * Disabled by default in standard international mode; enabled only when
 * the administrator or room ruleset activates the `ng_english_v1` pack.
 */
const NIGERIAN_VOCABULARY_PACK_WORDS: ReadonlyArray<string> = [
  'ABEG', 'AGBADA', 'AKARA', 'AMALA', 'ANKARA', 'ASOEBI', 'BUBA', 'DANFO',
  'EGUSI', 'EWEDU', 'GARRI', 'GBAGADA', 'GELE', 'GOBE', 'HARMATTAN', 'IRO',
  'JOLLOF', 'KOBO', 'KULI', 'LAGOS', 'MAMA', 'MOIMOI', 'NAIRA', 'NIGERIA',
  'NIGERIAN', 'OBA', 'OGBONO', 'OKADA', 'OKRO', 'OWAMBE', 'PLANTAIN',
  'PUFFPUFF', 'SHAKU', 'SUYA', 'WAHALA', 'YAMS', 'YORUBA', 'ZOBO',
];

/**
 * Essential standard two-letter Scrabble words (ensures complete CSW/TWL compatibility
 * alongside the MIT-licensed open English word list).
 */
const STANDARD_TWO_LETTER_WORDS: ReadonlyArray<string> = [
  'AA', 'AB', 'AD', 'AE', 'AG', 'AH', 'AI', 'AL', 'AM', 'AN', 'AR', 'AS', 'AT', 'AW', 'AX', 'AY',
  'BA', 'BE', 'BI', 'BO', 'BY', 'DA', 'DE', 'DO', 'ED', 'EF', 'EH', 'EL', 'EM', 'EN', 'ER', 'ES',
  'ET', 'EW', 'EX', 'FA', 'FE', 'GI', 'GO', 'HA', 'HE', 'HI', 'HM', 'HO', 'ID', 'IF', 'IN', 'IS',
  'IT', 'JO', 'KA', 'KI', 'LA', 'LI', 'LO', 'MA', 'ME', 'MI', 'MM', 'MO', 'MU', 'MY', 'NA', 'NE',
  'NO', 'NU', 'OD', 'OE', 'OF', 'OH', 'OI', 'OK', 'OM', 'ON', 'OP', 'OR', 'OS', 'OW', 'OX', 'OY',
  'PA', 'PE', 'PI', 'PO', 'QI', 'RE', 'SH', 'SI', 'SO', 'TA', 'TE', 'TI', 'TO', 'UH', 'UM', 'UN',
  'UP', 'US', 'UT', 'WE', 'WO', 'XI', 'XU', 'YA', 'YE', 'YO', 'ZA',
];

/**
 * Replaceable, configurable Scrabble Dictionary Adapter.
 * Uses the MIT-licensed `an-array-of-english-words` open English lexicon (~275k words)
 * with explicit version tracking and modular admin-configurable vocabulary extensions.
 */
export class OpenEnglishDictionaryAdapter implements IDictionaryAdapter {
  readonly id = 'trc_open_english';
  readonly name = 'TRC Open English Lexicon';
  readonly version = 'TRC-EN-2026.1';
  readonly license = 'MIT (an-array-of-english-words)';

  private baseSet: Set<string>;
  private extensionPacks: Map<string, { meta: DictionaryExtensionPack; words: Set<string> }>;
  private aiWordCache: string[] | null = null;

  constructor(options?: { enableNigerianPack?: boolean; customWords?: string[] }) {
    this.baseSet = new Set<string>();

    const rawList = englishWords as string[];
    for (let i = 0; i < rawList.length; i++) {
      const w = rawList[i];
      if (w.length >= 2 && w.length <= 15 && /^[a-z]+$/.test(w)) {
        this.baseSet.add(w.toUpperCase());
      }
    }
    for (const two of STANDARD_TWO_LETTER_WORDS) {
      this.baseSet.add(two);
    }

    if (options?.customWords) {
      for (const cw of options.customWords) {
        const clean = cw.trim().toUpperCase();
        if (/^[A-Z]{2,15}$/.test(clean)) {
          this.baseSet.add(clean);
        }
      }
    }

    const ngSet = new Set(NIGERIAN_VOCABULARY_PACK_WORDS.map((w) => w.toUpperCase()));
    this.extensionPacks = new Map([
      [
        'ng_english_v1',
        {
          meta: {
            id: 'ng_english_v1',
            name: 'TRC Curated Nigerian English Pack',
            version: 'NG-1.0',
            description: 'Approved Nigerian English vocabulary extension for TRC regional rooms.',
            enabled: Boolean(options?.enableNigerianPack),
            wordCount: ngSet.size,
          },
          words: ngSet,
        },
      ],
    ]);
  }

  isValidWord(word: string): boolean {
    const clean = word.trim().toUpperCase();
    if (clean.length < 2 || clean.length > 15 || !/^[A-Z]+$/.test(clean)) {
      return false;
    }
    if (this.baseSet.has(clean)) return true;

    for (const pack of this.extensionPacks.values()) {
      if (pack.meta.enabled && pack.words.has(clean)) {
        return true;
      }
    }
    return false;
  }

  getExtensionPacks(): DictionaryExtensionPack[] {
    return Array.from(this.extensionPacks.values()).map((p) => ({ ...p.meta }));
  }

  setExtensionPackEnabled(packId: string, enabled: boolean): void {
    const pack = this.extensionPacks.get(packId);
    if (pack) {
      pack.meta.enabled = enabled;
      this.aiWordCache = null;
    }
  }

  getWordCount(): number {
    let total = this.baseSet.size;
    for (const pack of this.extensionPacks.values()) {
      if (pack.meta.enabled) total += pack.words.size;
    }
    return total;
  }

  getWordsByLength(minLen: number, maxLen: number): string[] {
    if (!this.aiWordCache) {
      const list: string[] = [];
      for (const w of this.baseSet) {
        if (w.length >= 2 && w.length <= 9) list.push(w);
      }
      for (const pack of this.extensionPacks.values()) {
        if (pack.meta.enabled) {
          for (const w of pack.words) {
            if (w.length >= 2 && w.length <= 9) list.push(w);
          }
        }
      }
      this.aiWordCache = list;
    }
    return this.aiWordCache.filter((w) => w.length >= minLen && w.length <= maxLen);
  }
}

// Shared dictionary singleton factory cached per configuration
let standardDict: OpenEnglishDictionaryAdapter | null = null;
let nigerianPackDict: OpenEnglishDictionaryAdapter | null = null;

export function getScrabbleDictionary(ruleset = 'standard_english'): IDictionaryAdapter {
  if (ruleset === 'nigerian_pack_scrabble') {
    if (!nigerianPackDict) {
      nigerianPackDict = new OpenEnglishDictionaryAdapter({ enableNigerianPack: true });
    }
    return nigerianPackDict;
  }
  if (!standardDict) {
    standardDict = new OpenEnglishDictionaryAdapter({ enableNigerianPack: false });
  }
  return standardDict;
}
