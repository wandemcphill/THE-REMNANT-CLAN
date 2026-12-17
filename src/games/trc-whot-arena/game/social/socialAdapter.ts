/**
 * Table talk types and reaction catalogues shared by the HUD and the online adapter.
 *
 * Everything here is presentation. Chat, emoji and stickers travel through `/api/whot/matches/:id/social` (validated,
 * throttled, channel-split on the server). Gifts are NOT modelled here: they use TRC's existing gift catalogue, wallet,
 * ledger and animation engine (`GiftPickerModal` + `GiftStageOverlayHost`, context `whot_arena`).
 */

export type ChatChannel = 'player' | 'spectator';

export interface ArenaChatMessage {
  messageId: string;
  channel: ChatChannel;
  senderId: string;
  senderName: string;
  senderAvatarId: string;
  text: string;
  kind: 'text' | 'reaction' | 'sticker' | 'gift_notice';
  timestampUtc: string;
}

/** Ids must match EMOJI_IDS / STICKER_IDS in src/lib/whot/social-service.ts (the server validates against them). */
export const EMOJI_GLYPHS: Readonly<Record<string, string>> = {
  gg: '🤝',
  wow: '😮',
  laugh: '😂',
  fire: '🔥',
  clap: '👏',
  cry: '😢',
  think: '🤔',
  love: '❤️',
  shock: '😱',
  salute: '🫡',
};

export const STICKER_LABELS: Readonly<Record<string, string>> = {
  whot_called: 'WHOT!',
  last_card: 'Last card!',
  pick_two: 'Pick two!',
  pick_three: 'Pick three!',
  general_market: 'General market!',
  nice_play: 'Nice play!',
  oya_play: 'Oya, play!',
  chai: 'Chai!',
  better_luck: 'Better luck next time',
  champion: 'Champion!',
};

export function reactionText(kind: 'emoji' | 'sticker', id: string): string {
  return kind === 'emoji' ? (EMOJI_GLYPHS[id] ?? '🙂') : (STICKER_LABELS[id] ?? id);
}
