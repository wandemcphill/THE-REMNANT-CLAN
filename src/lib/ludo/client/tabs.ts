/** Hub tab ids. Lives outside the client component so server pages can validate `?tab=` without a client boundary. */
export const LUDO_TAB_IDS = ["quick", "computer", "rooms", "tournaments", "themes", "stats", "history"] as const;
export type LudoTabId = (typeof LUDO_TAB_IDS)[number];

export function parseTab(raw: string | undefined | null): LudoTabId {
  return (LUDO_TAB_IDS as readonly string[]).includes(raw ?? "") ? (raw as LudoTabId) : "quick";
}
