'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { AnimationQuality, TrcPreferenceStore, TrcUserPreferences } from '../types';
import { defaultPreferenceAdapter } from './preferenceAdapter';
import { trcSoundEngine } from '../audio/soundEngine';

export interface TrcPreferencesContextValue {
  preferences: TrcUserPreferences;
  setMuted: (muted: boolean) => void;
  toggleMuted: () => void;
  setVoiceOversEnabled: (enabled: boolean) => void;
  setVolume: (volume: number) => void;
  setLowData: (lowData: boolean) => void;
  setReducedMotion: (reducedMotion: boolean) => void;
  setAnimationQuality: (quality: AnimationQuality) => void;
  store: TrcPreferenceStore;
}

const TrcPreferencesContext = createContext<TrcPreferencesContextValue | null>(null);

export interface TrcPreferencesProviderProps {
  children: ReactNode;
  store?: TrcPreferenceStore;
}

export function TrcPreferencesProvider({
  children,
  store = defaultPreferenceAdapter,
}: TrcPreferencesProviderProps) {
  const [preferences, setPreferences] = useState<TrcUserPreferences>(() => store.getPreferences());

  useEffect(() => {
    trcSoundEngine.syncPreferences({
      muted: preferences.muted,
      volume: preferences.volume,
      voiceOversEnabled: preferences.voiceOversEnabled,
    });
    store.savePreferences(preferences);
  }, [preferences, store]);

  const setMuted = useCallback((muted: boolean) => {
    if (!muted) {
      trcSoundEngine.unlockByUserGesture();
    }
    trcSoundEngine.setMuted(muted);
    setPreferences((prev) => ({
      ...prev,
      muted,
      soundUnlocked: !muted ? true : prev.soundUnlocked,
    }));
  }, []);

  const toggleMuted = useCallback(() => {
    setPreferences((prev) => {
      const nextMuted = !prev.muted;
      if (!nextMuted) {
        trcSoundEngine.unlockByUserGesture();
      }
      trcSoundEngine.setMuted(nextMuted);
      return {
        ...prev,
        muted: nextMuted,
        soundUnlocked: !nextMuted ? true : prev.soundUnlocked,
      };
    });
  }, []);

  const setVoiceOversEnabled = useCallback((voiceOversEnabled: boolean) => {
    trcSoundEngine.setVoiceOversEnabled(voiceOversEnabled);
    setPreferences((prev) => ({ ...prev, voiceOversEnabled }));
  }, []);

  const setVolume = useCallback((volume: number) => {
    const clamped = Math.min(1, Math.max(0, volume));
    trcSoundEngine.setVolume(clamped);
    setPreferences((prev) => ({ ...prev, volume: clamped }));
  }, []);

  const setLowData = useCallback((lowData: boolean) => {
    setPreferences((prev) => ({ ...prev, lowData }));
  }, []);

  const setReducedMotion = useCallback((reducedMotion: boolean) => {
    setPreferences((prev) => ({ ...prev, reducedMotion }));
  }, []);

  const setAnimationQuality = useCallback((animationQuality: AnimationQuality) => {
    setPreferences((prev) => ({ ...prev, animationQuality }));
  }, []);

  const value = useMemo<TrcPreferencesContextValue>(
    () => ({
      preferences,
      setMuted,
      toggleMuted,
      setVoiceOversEnabled,
      setVolume,
      setLowData,
      setReducedMotion,
      setAnimationQuality,
      store,
    }),
    [
      preferences,
      setMuted,
      toggleMuted,
      setVoiceOversEnabled,
      setVolume,
      setLowData,
      setReducedMotion,
      setAnimationQuality,
      store,
    ]
  );

  return <TrcPreferencesContext.Provider value={value}>{children}</TrcPreferencesContext.Provider>;
}

export function useTrcPreferences(): TrcPreferencesContextValue {
  const ctx = useContext(TrcPreferencesContext);
  if (!ctx) {
    throw new Error('useTrcPreferences must be used within a TrcPreferencesProvider');
  }
  return ctx;
}

