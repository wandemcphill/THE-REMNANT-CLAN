import {
  DEFAULT_TRC_PREFERENCES,
  type TrcPreferenceStore,
  type TrcUserPreferences,
} from '../types';

const STORAGE_KEYS = {
  preferences: 'trc.v1.preferences',
  favorites: 'trc.v1.sticker_favorites',
  recents: 'trc.v1.sticker_recents',
} as const;

const MAX_RECENTS = 24;

function readStorageJson<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function writeStorageJson<T>(key: string, value: T): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota or storage restriction errors cleanly
  }
}

/**
 * Default prototype adapter using localStorage.
 * Replace this with a TRC API-backed adapter during Cursor integration.
 */
export class LocalStoragePreferenceAdapter implements TrcPreferenceStore {
  getPreferences(): TrcUserPreferences {
    const saved = readStorageJson<Partial<TrcUserPreferences>>(STORAGE_KEYS.preferences, {});
    const prefersReduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    return {
      ...DEFAULT_TRC_PREFERENCES,
      reducedMotion: prefersReduced,
      ...saved,
      // Always start soundUnlocked as false until explicit user interaction in session
      soundUnlocked: false,
    };
  }

  savePreferences(next: TrcUserPreferences): void {
    const { soundUnlocked: _ignored, ...persistable } = next;
    writeStorageJson(STORAGE_KEYS.preferences, persistable);
  }

  getFavoriteStickerIds(): string[] {
    const raw = readStorageJson<unknown>(STORAGE_KEYS.favorites, []);
    return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === 'string') : [];
  }

  saveFavoriteStickerIds(ids: string[]): void {
    writeStorageJson(STORAGE_KEYS.favorites, Array.from(new Set(ids)));
  }

  getRecentStickerIds(): string[] {
    const raw = readStorageJson<unknown>(STORAGE_KEYS.recents, []);
    return Array.isArray(raw)
      ? raw.filter((v): v is string => typeof v === 'string').slice(0, MAX_RECENTS)
      : [];
  }

  saveRecentStickerIds(ids: string[]): void {
    writeStorageJson(STORAGE_KEYS.recents, Array.from(new Set(ids)).slice(0, MAX_RECENTS));
  }
}

/**
 * In-memory preference adapter for SSR, isolated embeds, and automated unit tests.
 */
export class MemoryPreferenceAdapter implements TrcPreferenceStore {
  private prefs: TrcUserPreferences;
  private favorites: string[];
  private recents: string[];

  constructor(initial?: {
    preferences?: Partial<TrcUserPreferences>;
    favorites?: string[];
    recents?: string[];
  }) {
    this.prefs = { ...DEFAULT_TRC_PREFERENCES, ...initial?.preferences };
    this.favorites = [...(initial?.favorites ?? [])];
    this.recents = [...(initial?.recents ?? [])];
  }

  getPreferences(): TrcUserPreferences {
    return { ...this.prefs };
  }

  savePreferences(next: TrcUserPreferences): void {
    this.prefs = { ...next };
  }

  getFavoriteStickerIds(): string[] {
    return [...this.favorites];
  }

  saveFavoriteStickerIds(ids: string[]): void {
    this.favorites = Array.from(new Set(ids));
  }

  getRecentStickerIds(): string[] {
    return [...this.recents];
  }

  saveRecentStickerIds(ids: string[]): void {
    this.recents = Array.from(new Set(ids)).slice(0, MAX_RECENTS);
  }
}

export const defaultPreferenceAdapter = new LocalStoragePreferenceAdapter();
