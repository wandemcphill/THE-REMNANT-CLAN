/**
 * Shared foundational types for The Remnant Clan (TRC)
 * Universal Gift Animation Engine & Sticker System.
 */

export type TrcContextType =
  | 'live'
  | 'game'
  | 'chat'
  | 'group'
  | 'dm'
  | 'post'
  | 'comment'
  | 'community'
  | 'tournament'
  | 'profile'
  | 'custom';

export type AnimationQuality = 'high' | 'medium' | 'low';

export interface TrcUserPreferences {
  /** Mute audio effects while keeping visual animations active. */
  muted: boolean;
  /** True only after user explicitly enables audio or interacts with unmute. */
  soundUnlocked: boolean;
  /** Enable authentic Nigerian Pidgin & street slang voice-overs on Tier 3 gifts. */
  voiceOversEnabled: boolean;
  /** Audio effect master volume from 0.0 to 1.0. */
  volume: number;
  /** Low-Data mode: lowers particle counts, disables heavy blur/glow filters. */
  lowData: boolean;
  /** Reduced-Motion mode: minimizes intense motion while preserving clear feedback. */
  reducedMotion: boolean;
  /** Rendering quality preset for particle simulation and visual layers. */
  animationQuality: AnimationQuality;
}

export const DEFAULT_TRC_PREFERENCES: TrcUserPreferences = {
  muted: true,
  soundUnlocked: false,
  voiceOversEnabled: true,
  volume: 0.65,
  lowData: false,
  reducedMotion: false,
  animationQuality: 'high',
};

export interface TrcPreferenceStore {
  getPreferences(): TrcUserPreferences;
  savePreferences(next: TrcUserPreferences): void;
  getFavoriteStickerIds(): string[];
  saveFavoriteStickerIds(ids: string[]): void;
  getRecentStickerIds(): string[];
  saveRecentStickerIds(ids: string[]): void;
}
