"use client";

import { useSyncExternalStore } from "react";
import {
  getGiftEnginePreferences,
  SERVER_PREFERENCES,
  subscribeGiftEnginePreferences,
  updateGiftEnginePreferences,
} from "./gift-engine-preferences";
import type { TrcUserPreferences } from "../shared/types";

/** Reactive viewer preferences for gift & sticker presentation (SSR-safe). */
export function useGiftEnginePreferences(): TrcUserPreferences {
  return useSyncExternalStore(
    subscribeGiftEnginePreferences,
    getGiftEnginePreferences,
    () => SERVER_PREFERENCES,
  );
}

export { updateGiftEnginePreferences };
