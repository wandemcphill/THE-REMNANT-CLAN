/**
 * Universal Sticker & Meme System types for The Remnant Clan (TRC).
 * Completely decoupled from the Gift Animation Engine.
 */

export type StickerAnimationPreset =
  | 'none'
  | 'gif'
  | 'pulse'
  | 'bounce'
  | 'float'
  | 'vibe'
  | 'shimmer'
  | 'tilt';

export interface StickerPack {
  id: string;
  name: string;
  shortName: string;
  description: string;
  accentHex: string;
  order: number;
  enabled: boolean;
}

export interface StickerItem {
  id: string;
  name: string;
  description: string;
  packId: string;
  category: string;
  assetPath: string;
  tags: readonly string[];
  animated: boolean;
  animationPreset: StickerAnimationPreset;
  popular?: boolean;
  enabled: boolean;
  width?: number;
  height?: number;
}

export interface StickerSender {
  id?: string;
  name: string;
  roleLabel?: string;
}

export interface StickerMessageEvent {
  id: string;
  stickerId: string;
  sender: StickerSender;
  timestamp: string;
  contextType?: string;
  contextId?: string;
}
