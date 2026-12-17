import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TRC_PREFERENCES, type TrcPreferenceStore, type TrcUserPreferences } from "../shared/types";
import {
  __setGiftEnginePreferenceAdapter,
  getGiftEnginePreferences,
  subscribeGiftEnginePreferences,
  updateGiftEnginePreferences,
} from "./gift-engine-preferences";

function memoryAdapter(initial: Partial<TrcUserPreferences> = {}) {
  let saved: TrcUserPreferences = { ...DEFAULT_TRC_PREFERENCES, ...initial };
  const adapter: TrcPreferenceStore = {
    getPreferences: () => saved,
    savePreferences: (next) => {
      saved = next;
    },
  } as TrcPreferenceStore;
  return { adapter, read: () => saved };
}

beforeEach(() => {
  __setGiftEnginePreferenceAdapter(memoryAdapter().adapter);
});
afterEach(() => vi.restoreAllMocks());

describe("gift engine preferences", () => {
  it("starts muted with defaults and persists every change through the adapter", () => {
    const mem = memoryAdapter();
    __setGiftEnginePreferenceAdapter(mem.adapter);
    expect(getGiftEnginePreferences().muted).toBe(true);
    updateGiftEnginePreferences({ lowData: true, reducedMotion: true, animationQuality: "low" });
    expect(mem.read()).toMatchObject({ lowData: true, reducedMotion: true, animationQuality: "low" });
    expect(getGiftEnginePreferences().lowData).toBe(true);
  });

  it("clamps volume and unlocks audio only on an explicit unmute", () => {
    expect(updateGiftEnginePreferences({ volume: 7 }).volume).toBe(1);
    expect(updateGiftEnginePreferences({ volume: -3 }).volume).toBe(0);
    expect(getGiftEnginePreferences().soundUnlocked).toBe(false);
    updateGiftEnginePreferences({ muted: false });
    expect(getGiftEnginePreferences().soundUnlocked).toBe(true);
  });

  it("notifies subscribers and stops after unsubscribe", () => {
    const listener = vi.fn();
    const off = subscribeGiftEnginePreferences(listener);
    updateGiftEnginePreferences({ voiceOversEnabled: false });
    expect(listener).toHaveBeenCalledTimes(1);
    off();
    updateGiftEnginePreferences({ voiceOversEnabled: true });
    expect(listener).toHaveBeenCalledTimes(1);
  });
});