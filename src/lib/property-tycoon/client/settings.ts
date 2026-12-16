/** Player-side presentation settings. Cosmetic only: nothing here can influence the engine. */
export const QUALITY_TIERS = ["LOW_MOBILE", "MEDIUM", "HIGH"] as const;
export type QualityTier = (typeof QUALITY_TIERS)[number];

export interface TycoonClientSettings {
  muted: boolean;
  lowData: boolean;
  reducedMotion: boolean;
  qualityTier: QualityTier;
}

const KEY = "trc.property-tycoon.settings.v1";

export function defaultSettings(env: { reducedMotion?: boolean; saveData?: boolean; narrow?: boolean } = {}): TycoonClientSettings {
  return {
    muted: false,
    lowData: Boolean(env.saveData),
    reducedMotion: Boolean(env.reducedMotion),
    qualityTier: env.narrow || env.saveData ? "LOW_MOBILE" : "MEDIUM",
  };
}

export function sanitizeSettings(raw: unknown, base: TycoonClientSettings): TycoonClientSettings {
  if (!raw || typeof raw !== "object") return base;
  const r = raw as Record<string, unknown>;
  return {
    muted: typeof r.muted === "boolean" ? r.muted : base.muted,
    lowData: typeof r.lowData === "boolean" ? r.lowData : base.lowData,
    reducedMotion: typeof r.reducedMotion === "boolean" ? r.reducedMotion : base.reducedMotion,
    qualityTier: (QUALITY_TIERS as readonly string[]).includes(String(r.qualityTier)) ? (r.qualityTier as QualityTier) : base.qualityTier,
  };
}

export function loadSettings(): TycoonClientSettings {
  if (typeof window === "undefined") return defaultSettings();
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  const base = defaultSettings({
    reducedMotion: window.matchMedia?.("(prefers-reduced-motion: reduce)").matches,
    saveData: conn?.saveData,
    narrow: window.matchMedia?.("(max-width: 700px)").matches,
  });
  try {
    const stored = window.localStorage.getItem(KEY);
    return stored ? sanitizeSettings(JSON.parse(stored), base) : base;
  } catch {
    return base;
  }
}

export function saveSettings(s: TycoonClientSettings): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // storage may be unavailable (private mode); settings then last for the page only
  }
}
