import {
  DEFAULT_TRC_PREFERENCES,
  type TrcPreferenceStore,
  type TrcUserPreferences,
} from "../shared/types";
import { LocalStoragePreferenceAdapter } from "../shared/preferences/preferenceAdapter";
import { trcSoundEngine } from "../shared/audio/soundEngine";

/**
 * Viewer-level gift & sticker presentation preferences (mute, volume, voice-overs, low-data,
 * reduced motion, quality). Presentation-only: nothing here is financial. Persisted per browser
 * through `LocalStoragePreferenceAdapter`; every mounted host shares one in-memory store so
 * toggling in any UI updates all stages immediately.
 */
type Listener = () => void;

let adapter: TrcPreferenceStore = new LocalStoragePreferenceAdapter();
let current: TrcUserPreferences | null = null;
const listeners = new Set<Listener>();
let storageBound = false;

/** Stable object used for server rendering and the first client render. */
export const SERVER_PREFERENCES: TrcUserPreferences = DEFAULT_TRC_PREFERENCES;

function saveDataEnabled(): boolean {
  if (typeof navigator === "undefined") return false;
  const connection = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  return Boolean(connection?.saveData);
}

function load(): TrcUserPreferences {
  const base = adapter.getPreferences();
  // Honour the browser's Data Saver setting until the viewer chooses explicitly.
  const hasSaved =
    typeof window !== "undefined" && window.localStorage?.getItem("trc.v1.preferences") !== null;
  return hasSaved || !saveDataEnabled() ? base : { ...base, lowData: true };
}

function bindStorageSync(): void {
  if (storageBound || typeof window === "undefined") return;
  storageBound = true;
  window.addEventListener("storage", (event) => {
    if (event.key !== "trc.v1.preferences") return;
    current = load();
    emit();
  });
}

function emit(): void {
  for (const listener of [...listeners]) listener();
}

export function getGiftEnginePreferences(): TrcUserPreferences {
  if (!current) {
    current = load();
    bindStorageSync();
  }
  return current;
}

export function subscribeGiftEnginePreferences(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function updateGiftEnginePreferences(patch: Partial<TrcUserPreferences>): TrcUserPreferences {
  const next: TrcUserPreferences = { ...getGiftEnginePreferences(), ...patch };
  next.volume = Math.min(1, Math.max(0, next.volume));
  if (patch.muted === false) {
    trcSoundEngine.unlockByUserGesture();
    next.soundUnlocked = true;
  }
  current = next;
  trcSoundEngine.syncPreferences({
    muted: next.muted,
    volume: next.volume,
    voiceOversEnabled: next.voiceOversEnabled,
  });
  adapter.savePreferences(next);
  emit();
  return next;
}

/** Test seam: swap the persistence adapter and reset the in-memory snapshot. */
export function __setGiftEnginePreferenceAdapter(next: TrcPreferenceStore): void {
  adapter = next;
  current = null;
  emit();
}
