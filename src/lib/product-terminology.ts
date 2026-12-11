/**
 * Canonical TRC product terminology (PRODUCT.md).
 * Prefer these labels in member/admin UI copy and route chrome.
 */
export const PRODUCT_TERMS = {
  affiliates: "affiliates",
  affiliate: "affiliate",
  boxGames: "box games",
  boxGame: "box game",
} as const;

/** Whole-word leftovers that must not appear in product-facing UI copy. */
export const FORBIDDEN_PRODUCT_TERM_PATTERNS: ReadonlyArray<{
  id: string;
  pattern: RegExp;
  prefer: string;
}> = [
  {
    id: "athletes",
    pattern: /\bathletes?\b/i,
    prefer: PRODUCT_TERMS.affiliates,
  },
  {
    id: "buzz-games",
    // "buzz game(s)" with space, hyphen, or underscore — not buzzer / buzz_open UX.
    pattern: /\bbuzz[\s_-]+games?\b/i,
    prefer: PRODUCT_TERMS.boxGames,
  },
];

export type TerminologyHit = {
  id: string;
  prefer: string;
  match: string;
  line: number;
  column: number;
};

export function findForbiddenProductTerms(source: string): TerminologyHit[] {
  const hits: TerminologyHit[] = [];
  const lines = source.split(/\r?\n/);

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex];
    for (const rule of FORBIDDEN_PRODUCT_TERM_PATTERNS) {
      rule.pattern.lastIndex = 0;
      const global = new RegExp(rule.pattern.source, rule.pattern.flags.includes("g") ? rule.pattern.flags : `${rule.pattern.flags}g`);
      for (const match of line.matchAll(global)) {
        hits.push({
          id: rule.id,
          prefer: rule.prefer,
          match: match[0],
          line: lineIndex + 1,
          column: (match.index ?? 0) + 1,
        });
      }
    }
  }

  return hits;
}
