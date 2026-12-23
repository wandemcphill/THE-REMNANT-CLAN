/**
 * TRC WHOT ARENA — In-Match Diegetic HUD & Controls.
 * - Zero backdrop-filter over WebGL (crisp solid/rgba obsidian surfaces).
 * - Low-occlusion perimeter layout so the 3D table, avatars, cards, and wall TV stay unobstructed.
 * - Strictly enforces Spectator Privacy (Spectator Mode consumes ONLY SpectatorPublicProjection).
 * - Includes Join Next Round FIFO queue UI, WHOT shape picker, 7 camera presets,
 *   Male/Female Announcer & Audio drawer, Separated Player/Spectator Chat + TRC Gift test panel,
 *   and single-focus Pause / Round-Over / Victory modals.
 */

import React, { useState } from 'react';
import { GameViewSwitch, type GameViewMode } from '@/components/games/GameViewPreference';
import {
  Camera,
  Eye,
  Gift,
  Home,
  Megaphone,
  MessageSquare,
  Pause,
  Play,
  RotateCcw,
  Send,
  Settings2,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  AnnouncerPreferences,
  AnnouncerVoiceGender,
  QueuedAnnouncement,
} from '@/games/trc-whot-arena/game/announcer/announcerManager';
import type { AudioChannelSettings } from '@/games/trc-whot-arena/game/audio/soundEngine';
import {
  PLAYABLE_SHAPES,
  SHAPE_LABELS,
  type PlayableShape,
  type WhotCard,
} from '@/lib/games/whot/cards/catalogue';
import type { LegalMovesResult, WhotMatchState } from '@/lib/games/whot/engine/whotEngine';
import type { GraphicsQualityMode } from '@/games/trc-whot-arena/game/network/trcNetworkAdapter';
import {
  EMOJI_GLYPHS,
  STICKER_LABELS,
  type ArenaChatMessage,
  type ChatChannel,
} from '@/games/trc-whot-arena/game/social/socialAdapter';
import type { SpectatorPublicProjection } from '@/lib/games/whot/spectator/projection';
import type { CameraPresetId } from '@/games/trc-whot-arena/game/table/loungeScene3D';

export interface ActiveMatchMeta {
  title: string;
  buyInAmount: number;
  prizePoolSummary?: string;
  aiLevel?: number;
  isTournament?: boolean;
  isSpectator: boolean;
  /** `practice` = offline vs computer (no stakes, no results). `online` = server-authoritative table. */
  mode?: 'practice' | 'online';
  /** Verified payouts (TRC) by user id, shown on the final standings. Online only. */
  payouts?: Record<string, number>;
  /** Server settlement state for paid matches. */
  settlementStatus?: 'none' | 'pending' | 'settled' | 'refunded' | 'failed';
  /** Match closed without a result (cancelled / abandoned) and stakes were handled by the server. */
  terminated?: 'cancelled' | 'abandoned' | null;
}

export interface WaitlistState {
  /** The table allows spectators to queue for the next game. */
  available: boolean;
  queued: boolean;
  position: number | null;
}

interface MatchHUDProps {
  /** Only passed in player mode; in spectator mode we render strictly from spectatorProjection. */
  matchState: WhotMatchState | null;
  spectatorProjection: SpectatorPublicProjection;
  localPlayerId: string;
  legalMoves: LegalMovesResult | null;
  matchMeta: ActiveMatchMeta;
  paused: boolean;
  cameraPreset: CameraPresetId;
  latestAnnouncement: QueuedAnnouncement | null;
  announcerPrefs: AnnouncerPreferences;
  audioSettings: AudioChannelSettings;
  graphicsQuality: GraphicsQualityMode;
  playerMessages: readonly ArenaChatMessage[];
  spectatorMessages: readonly ArenaChatMessage[];
  /** Online only: waiting list for the next game (spectators). */
  waitlist?: WaitlistState | null;
  /** Online only: per-user gift presentation controls (gifts stay cosmetic). */
  giftsMuted?: boolean;
  reduceEffects?: boolean;
  /** Last server/network problem to surface (reconnecting, rejected move, ...). */
  notice?: string | null;
  connection?: 'live' | 'reconnecting' | 'offline';
  /** Server countdown (ms epoch) for the active turn, if any. */
  turnDeadlineAt?: number | null;
  presentationMode?: GameViewMode;
  onPresentationModeChange?: (mode: GameViewMode) => void;
  onPlayCard: (cardId: string) => void;
  onDrawCard: () => void;
  onDeclareWhotShape: (shape: PlayableShape) => void;
  onAnnounceLastCard: () => void;
  onStartNextRound: () => void;
  onPlayAgain: () => void;
  onPlayNextAiLevel?: () => void;
  onTogglePause: () => void;
  onExitToLobby: () => void;
  onSelectCameraPreset: (preset: CameraPresetId) => void;
  onUpdateAnnouncerPrefs: (partial: Partial<AnnouncerPreferences>) => void;
  onPreviewAnnouncer: (gender: AnnouncerVoiceGender) => void;
  onUpdateAudioSettings: (partial: Partial<AudioChannelSettings>) => void;
  onChangeGraphicsQuality: (q: GraphicsQualityMode) => void;
  onSendChatMessage: (channel: ChatChannel, text: string) => void;
  /** Online only. Emoji / sticker ids are validated server-side. */
  onSendReaction?: (kind: 'emoji' | 'sticker', id: string) => void;
  /** Online only. Opens TRC's gift catalogue (wallet + ledger); never part of the game engine. */
  onOpenGiftPicker?: () => void;
  onToggleGiftsMuted?: () => void;
  onToggleReduceEffects?: () => void;
  onResign?: () => void;
  onReportMatch?: (reason: string) => Promise<string | null>;
  onJoinWaitlist?: (termsAccepted: boolean) => Promise<string | null>;
  onLeaveWaitlist?: () => void;
}

const CAMERA_OPTIONS: { id: CameraPresetId; label: string }[] = [
  { id: 'player_seat', label: 'Player Seat' },
  { id: 'full_table', label: 'Full Table' },
  { id: 'card_play', label: 'Table Focus' },
  { id: 'opponent_closeup', label: 'Opponents' },
  { id: 'special_reaction', label: 'Side Angle' },
  { id: 'tournament_overview', label: 'TV & Lounge' },
];

const SHAPE_GLYPHS: Record<PlayableShape, string> = {
  ball: '●',
  angle: '▲',
  cross: '✚',
  carpet: '■',
  star: '★',
};

function CardFacePill({
  card,
  playable,
  onClick,
}: {
  card: WhotCard;
  playable: boolean;
  onClick: () => void;
}) {
  const isWhot = card.shape === 'whot';
  const symbol = isWhot ? 'W' : SHAPE_GLYPHS[card.shape];
  return (
    <button
      type="button"
      disabled={!playable}
      onClick={onClick}
      aria-label={`Play ${isWhot ? 'WHOT' : SHAPE_LABELS[card.shape].nigerian} ${card.number}`}
      className={`group relative flex h-24 w-16 shrink-0 flex-col items-center justify-between rounded-lg border px-1.5 py-1.5 transition sm:h-28 sm:w-[74px] ${
        playable
          ? 'cursor-pointer border-[#F5C542] bg-[#FAF4E8] text-[#5B1325] shadow-lg hover:-translate-y-2'
          : 'cursor-not-allowed border-white/15 bg-[#DFD7C8]/70 text-[#5B1325]/60 opacity-65'
      }`}
    >
      <div className="flex w-full items-center justify-between text-[11px] font-extrabold leading-none tabular-nums">
        <span>{card.number}</span>
        <span>{symbol}</span>
      </div>
      <div className="text-2xl leading-none font-black">{symbol}</div>
      <div className="flex w-full items-center justify-between text-[10px] font-bold leading-none">
        <span className="truncate uppercase tracking-tighter">
          {isWhot ? 'WHOT' : SHAPE_LABELS[card.shape].nigerian}
        </span>
        <span className="tabular-nums">{card.number}</span>
      </div>
    </button>
  );
}

export const MatchHUD: React.FC<MatchHUDProps> = ({
  matchState,
  spectatorProjection,
  localPlayerId,
  legalMoves,
  matchMeta,
  paused,
  cameraPreset,
  latestAnnouncement,
  announcerPrefs,
  audioSettings,
  graphicsQuality,
  playerMessages,
  spectatorMessages,
  waitlist,
  giftsMuted = false,
  reduceEffects = false,
  notice,
  connection = 'live',
  turnDeadlineAt,
  presentationMode = '3d',
  onPresentationModeChange = () => {},
  onPlayCard,
  onDrawCard,
  onDeclareWhotShape,
  onAnnounceLastCard,
  onStartNextRound,
  onPlayAgain,
  onPlayNextAiLevel,
  onTogglePause,
  onExitToLobby,
  onSelectCameraPreset,
  onUpdateAnnouncerPrefs,
  onPreviewAnnouncer,
  onUpdateAudioSettings,
  onChangeGraphicsQuality,
  onSendChatMessage,
  onSendReaction,
  onOpenGiftPicker,
  onToggleGiftsMuted,
  onToggleReduceEffects,
  onResign,
  onReportMatch,
  onJoinWaitlist,
  onLeaveWaitlist,
}) => {
  const [drawer, setDrawer] = useState<'none' | 'audio' | 'chat' | 'camera'>('none');
  const [chatTab, setChatTab] = useState<ChatChannel>(matchMeta.isSpectator ? 'spectator' : 'player');
  const [chatInput, setChatInput] = useState('');
  const [joinTermsConfirmed, setJoinTermsConfirmed] = useState(matchMeta.buyInAmount === 0);
  const [joinFeedback, setJoinFeedback] = useState<string | null>(null);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);
  const [reportText, setReportText] = useState('');
  const [reportFeedback, setReportFeedback] = useState<string | null>(null);
  const online = matchMeta.mode === 'online';
  const [now, setNow] = useState(() => Date.now());
  React.useEffect(() => {
    if (!online || !turnDeadlineAt) return;
    const id = window.setInterval(() => setNow(Date.now()), 500);
    return () => window.clearInterval(id);
  }, [online, turnDeadlineAt]);
  const secondsLeft = online && turnDeadlineAt ? Math.max(0, Math.ceil((turnDeadlineAt - now) / 1000)) : null;

  const isSpectator = matchMeta.isSpectator;
  const pub = spectatorProjection;
  const localPlayer = !isSpectator && matchState
    ? matchState.players.find((p) => p.id === localPlayerId) ?? null
    : null;
  const localPublicPlayer = pub.players.find((p) => p.id === localPlayerId) ?? null;

  const isLocalTurn =
    !isSpectator &&
    matchState !== null &&
    matchState.phase === 'playing' &&
    matchState.players[matchState.activePlayerIndex]?.id === localPlayerId;

  const awaitingLocalWhot =
    !isSpectator &&
    matchState !== null &&
    matchState.phase === 'awaiting_whot_shape' &&
    matchState.awaitingWhotPlayerId === localPlayerId;

  const playableSet = new Set(legalMoves?.playableCardIds ?? []);
  const activePlayerPub = pub.players.find((p) => p.id === pub.activePlayerId);

  const visibleMessages = chatTab === 'player' && !isSpectator ? playerMessages : spectatorMessages;

  const handleChatSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim()) return;
    const channel: ChatChannel = isSpectator ? 'spectator' : chatTab;
    onSendChatMessage(channel, chatInput);
    setChatInput('');
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-2.5 sm:p-4">
      {/* TOP BAR */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        {/* Left: Active Rule / Shape / Penalty Status */}
        <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-xl border border-[#F5C542]/30 bg-[#0D0F16]/94 px-3.5 py-2 text-xs shadow-lg">
          <div className="flex items-center gap-2 pr-2 border-r border-white/10">
            <span className="font-[family-name:var(--font-trc-display)] text-sm font-bold text-[#F5C542]">
              {SHAPE_GLYPHS[pub.activeShape]} {SHAPE_LABELS[pub.activeShape].nigerian}
            </span>
            <span className="font-mono text-sm font-bold tabular-nums text-white">
              #{pub.activeNumber}
            </span>
          </div>

          <div className="flex items-center gap-3 text-[#C8CDD8]">
            <span>
              Market:{' '}
              <strong className="font-mono tabular-nums text-white">{pub.marketRemainingCount}</strong>
            </span>
            <span>
              Rd <strong className="font-mono tabular-nums text-white">{pub.roundNumber}</strong>
            </span>
            <span>
              Turn:{' '}
              <strong
                className={`rounded-md px-2.5 py-1 text-sm font-black uppercase tracking-wide ${
                  isLocalTurn
                    ? 'border border-[#2CEAA3]/70 bg-[#12352C] text-[#2CEAA3]'
                    : 'border border-[#F5C542]/70 bg-[#2A2110] text-[#F5C542]'
                }`}
                aria-live="polite"
              >
                {isLocalTurn ? 'YOUR TURN' : activePlayerPub ? `${activePlayerPub.displayName}'S TURN` : 'WAITING'}
              </strong>
            </span>
          </div>

          {pub.pendingPenalty.accumulatedCards > 0 && (
            <div className="rounded-md bg-[#FF4D2E] px-2 py-0.5 font-mono text-[11px] font-extrabold text-white">
              PICK {pub.pendingPenalty.accumulatedCards}!
            </div>
          )}

          {secondsLeft !== null && pub.phase !== 'match_over' && (
            <div
              data-testid="turn-timer"
              className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-extrabold tabular-nums ${
                secondsLeft <= 8 ? 'bg-[#FF4D2E] text-white' : 'bg-white/10 text-[#E7E9EE]'
              }`}
              aria-label={`${secondsLeft} seconds left`}
            >
              {secondsLeft}s
            </div>
          )}

          {online && connection !== 'live' && (
            <div className="rounded-md bg-[#F5C542] px-2 py-0.5 font-mono text-[11px] font-extrabold text-[#070709]">
              {connection === 'reconnecting' ? 'Reconnecting…' : 'Offline'}
            </div>
          )}
        </div>

        {/* Right: Utility Buttons */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          {isSpectator && (
            <span className="flex items-center gap-1.5 rounded-lg border border-[#2CEAA3]/45 bg-[#0D1A18]/95 px-3 py-2 text-xs font-bold text-[#2CEAA3]">
              <Eye className="h-3.5 w-3.5" />
              SPECTATOR MODE
            </span>
          )}

          <GameViewSwitch value={presentationMode} onChange={onPresentationModeChange} className="border-white/10 bg-[#0D0F16]/94" />
          {presentationMode === '3d' ? (
            <button
              type="button"
              onClick={() => setDrawer(drawer === 'camera' ? 'none' : 'camera')}
              title="Camera Angles"
              className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
                drawer === 'camera'
                  ? 'border-[#F5C542] bg-[#F5C542] text-[#070709]'
                  : 'border-white/15 bg-[#0D0F16]/94 text-[#E7E9EE] hover:border-[#F5C542]/50'
              }`}
            >
              <Camera className="h-4 w-4" />
              <span className="hidden md:inline">Camera</span>
            </button>
          ) : null}

          <button
            type="button"
            onClick={() => setDrawer(drawer === 'audio' ? 'none' : 'audio')}
            title="Voice Announcer, Audio & Graphics"
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
              drawer === 'audio'
                ? 'border-[#F5C542] bg-[#F5C542] text-[#070709]'
                : 'border-white/15 bg-[#0D0F16]/94 text-[#E7E9EE] hover:border-[#F5C542]/50'
            }`}
          >
            {announcerPrefs.muted && audioSettings.sfxMuted ? (
              <VolumeX className="h-4 w-4" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
            <span className="hidden md:inline">Audio</span>
          </button>

          {online && (
          <button
            type="button"
            data-testid="social-toggle"
            onClick={() => setDrawer(drawer === 'chat' ? 'none' : 'chat')}
            title="Chat, reactions & TRC Gifts"
            className={`flex items-center gap-1.5 rounded-lg border px-2.5 py-2 text-xs font-semibold transition ${
              drawer === 'chat'
                ? 'border-[#F5C542] bg-[#F5C542] text-[#070709]'
                : 'border-white/15 bg-[#0D0F16]/94 text-[#E7E9EE] hover:border-[#F5C542]/50'
            }`}
          >
            <MessageSquare className="h-4 w-4" />
            <span className="hidden md:inline">Social</span>
          </button>
          )}

          <button
            type="button"
            onClick={onTogglePause}
            title="Pause Match (P or Esc)"
            className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-[#0D0F16]/94 px-2.5 py-2 text-xs font-semibold text-[#E7E9EE] hover:border-[#F5C542]/50"
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* OPPONENT PUBLIC READOUTS + ANNOUNCER BANNER */}
      <div className="my-auto flex flex-col items-center gap-2 pointer-events-none">
        {/* Opponent strip top-center */}
        <div className="fixed top-16 left-1/2 z-20 flex max-w-[96vw] -translate-x-1/2 flex-wrap justify-center gap-1.5">
          {pub.players
            .filter((p) => isSpectator || p.id !== localPlayerId)
            .map((p) => {
              return (
                <div
                  key={p.id}
                  className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                    p.isActiveTurn
                      ? 'border-[#F5C542] bg-[#1A160E]/95 text-white'
                      : 'border-white/10 bg-[#0D0F16]/90 text-[#C8CDD8]'
                  }`}
                >
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center overflow-hidden rounded-full border border-white/20 bg-[#17221D] text-[10px] font-bold text-white">
                    {p.profilePhotoUrl
                      ? <img src={p.profilePhotoUrl} alt="" className="h-full w-full object-cover" />
                      : (p.username ?? p.displayName).slice(0, 2).toUpperCase()}
                  </span>
                  <span className="max-w-[115px] truncate font-semibold">{p.username ? `@${p.username}` : p.displayName}</span>
                  <span className="rounded-md bg-black/35 px-1.5 py-0.5 font-mono font-extrabold tabular-nums text-[#F5C542]">
                    {p.cardCount} {p.cardCount === 1 ? "CARD" : "CARDS"}
                  </span>
                  {p.announcedLastCard && (
                    <span className="font-mono text-[10px] font-bold text-[#FF4D2E]">LAST!</span>
                  )}
                </div>
              );
            })}
        </div>

        {/* Live Voice Announcer Caption */}
        {latestAnnouncement && (
          <div className="rounded-lg border border-[#F5C542]/45 bg-[#0D0F16]/94 px-4 py-1.5 text-center shadow-xl">
            <div className="flex items-center justify-center gap-2 text-xs font-bold tracking-wide text-[#F5C542]">
              <Megaphone className="h-3.5 w-3.5" />
              <span>{latestAnnouncement.phrase}</span>
            </div>
          </div>
        )}

        {/* Server / network notice (rejected move, reconnect, timeout) */}
        {notice && (
          <div
            role="status"
            data-testid="match-notice"
            className="rounded-lg border border-[#FF4D2E]/55 bg-[#1B1214]/95 px-4 py-1.5 text-xs font-semibold text-[#FFB4A6] shadow-xl"
          >
            {notice}
          </div>
        )}

        {/* WHOT Shape Declaration Picker */}
        {awaitingLocalWhot && (
          <div
            className="pointer-events-auto rounded-xl border border-[#F5C542] bg-[#0D0F16]/96 p-4 text-center shadow-2xl"
            role="dialog"
            aria-label="Declare WHOT Shape"
          >
            <div className="font-[family-name:var(--font-trc-display)] text-base font-bold text-[#F5C542]">
              WHOT 20 Played — Request a Shape!
            </div>
            <div className="mt-3 flex flex-wrap justify-center gap-2">
              {PLAYABLE_SHAPES.map((shape) => (
                <button
                  key={shape}
                  type="button"
                  onClick={() => onDeclareWhotShape(shape)}
                  className="flex items-center gap-2 rounded-lg border border-[#F5C542]/50 bg-[#181B26] px-4 py-2.5 text-sm font-bold text-white transition hover:bg-[#F5C542] hover:text-[#070709]"
                >
                  <span className="text-lg">{SHAPE_GLYPHS[shape]}</span>
                  <span>{SHAPE_LABELS[shape].nigerian}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* SIDE DRAWERS (Camera / Audio / Social) */}
      {drawer !== 'none' && (drawer !== 'camera' || presentationMode === '3d') && (
        <div className="pointer-events-auto fixed top-16 right-3 z-40 w-80 max-w-[calc(100vw-24px)] rounded-xl border border-[#F5C542]/35 bg-[#0D0F16]/96 p-4 text-xs text-[#E7E9EE] shadow-2xl">
          <div className="mb-3 flex items-center justify-between border-b border-white/10 pb-2">
            <span className="font-[family-name:var(--font-trc-display)] text-sm font-bold text-white">
              {drawer === 'camera'
                ? '3D Camera Presets'
                : drawer === 'audio'
                ? 'Announcer, Audio & Graphics'
                : 'Table Chat, Reactions & TRC Gifts'}
            </span>
            <button
              type="button"
              onClick={() => setDrawer('none')}
              aria-label="Close panel"
              className="rounded p-1 text-[#9EA4B3] hover:bg-white/10 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {drawer === 'camera' && (
            <div className="grid grid-cols-2 gap-2">
              {CAMERA_OPTIONS.map((cam) => (
                <button
                  key={cam.id}
                  type="button"
                  onClick={() => onSelectCameraPreset(cam.id)}
                  className={`rounded-lg border px-3 py-2 font-semibold transition ${
                    cameraPreset === cam.id
                      ? 'border-[#F5C542] bg-[#F5C542]/20 text-[#F5C542]'
                      : 'border-white/10 bg-[#141824] text-[#C8CDD8] hover:border-white/30'
                  }`}
                >
                  {cam.label}
                </button>
              ))}
            </div>
          )}

          {drawer === 'audio' && (
            <div className="space-y-3.5">
              {/* Announcer Voice */}
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="font-semibold text-white">Nigerian English Announcer</span>
                  <button
                    type="button"
                    onClick={() => onUpdateAnnouncerPrefs({ muted: !announcerPrefs.muted })}
                    className={`rounded px-2 py-0.5 font-semibold ${
                      announcerPrefs.muted
                        ? 'bg-[#FF4D2E]/20 text-[#FF4D2E]'
                        : 'bg-[#2CEAA3]/20 text-[#2CEAA3]'
                    }`}
                  >
                    {announcerPrefs.muted ? 'Muted' : 'Active'}
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['male', 'female'] as AnnouncerVoiceGender[]).map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => onUpdateAnnouncerPrefs({ voice: g })}
                      className={`rounded-lg border py-1.5 font-semibold capitalize ${
                        announcerPrefs.voice === g
                          ? 'border-[#F5C542] bg-[#F5C542]/18 text-[#F5C542]'
                          : 'border-white/10 bg-[#141824] text-[#C8CDD8]'
                      }`}
                    >
                      {g === 'male' ? 'Male (Chukwudi)' : 'Female (Zainab)'}
                    </button>
                  ))}
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={announcerPrefs.volume}
                    onChange={(e) => onUpdateAnnouncerPrefs({ volume: Number(e.target.value) })}
                    className="flex-1 accent-[#F5C542]"
                    aria-label="Announcer Volume"
                  />
                  <button
                    type="button"
                    onClick={() => onPreviewAnnouncer(announcerPrefs.voice)}
                    className="rounded border border-white/15 bg-white/5 px-2 py-1 text-[11px] hover:bg-white/10"
                  >
                    Preview
                  </button>
                </div>
              </div>

              {/* Independent SFX / Music / TV Ad Audio */}
              <div className="space-y-2 border-t border-white/10 pt-3">
                <div className="flex items-center justify-between">
                  <span>Card &amp; Drum SFX</span>
                  <button
                    type="button"
                    onClick={() => onUpdateAudioSettings({ sfxMuted: !audioSettings.sfxMuted })}
                    className="rounded border border-white/15 px-2 py-0.5"
                  >
                    {audioSettings.sfxMuted ? 'Off' : 'On'}
                  </button>
                </div>
                <div className="flex items-center justify-between">
                  <span>Lounge Percussion Loop</span>
                  <button
                    type="button"
                    onClick={() => onUpdateAudioSettings({ musicMuted: !audioSettings.musicMuted })}
                    className="rounded border border-white/15 px-2 py-0.5"
                  >
                    {audioSettings.musicMuted ? 'Off' : 'On'}
                  </button>
                </div>
                <div className="flex items-center justify-between">
                  <span>Wall TV Ad Audio (Default Off)</span>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateAudioSettings({ adVideoMuted: !audioSettings.adVideoMuted })
                    }
                    className="rounded border border-white/15 px-2 py-0.5"
                  >
                    {audioSettings.adVideoMuted ? 'Muted' : 'On'}
                  </button>
                </div>
              </div>

              {/* Graphics Quality */}
              <div className="border-t border-white/10 pt-3">
                <div className="mb-1.5 flex items-center gap-1.5 font-semibold text-white">
                  <Settings2 className="h-3.5 w-3.5 text-[#F5C542]" />
                  <span>3D Graphics Quality</span>
                </div>
                <div className="grid grid-cols-4 gap-1">
                  {(['auto', 'low', 'balanced', 'high'] as GraphicsQualityMode[]).map((q) => (
                    <button
                      key={q}
                      type="button"
                      onClick={() => onChangeGraphicsQuality(q)}
                      className={`rounded border py-1 uppercase font-semibold ${
                        graphicsQuality === q
                          ? 'border-[#F5C542] bg-[#F5C542]/20 text-[#F5C542]'
                          : 'border-white/10 bg-[#141824] text-[#9EA4B3]'
                      }`}
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {drawer === 'chat' && (
            <div className="space-y-3">
              {/* Separated Channel Tabs */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  disabled={isSpectator}
                  onClick={() => setChatTab('player')}
                  className={`rounded-lg border py-1.5 font-semibold ${
                    !isSpectator && chatTab === 'player'
                      ? 'border-[#F5C542] bg-[#F5C542]/18 text-[#F5C542]'
                      : isSpectator
                      ? 'cursor-not-allowed border-white/5 bg-[#090B10] text-[#555C6E]'
                      : 'border-white/10 bg-[#141824] text-[#C8CDD8]'
                  }`}
                >
                  Player Chat {isSpectator ? '(Locked)' : ''}
                </button>
                <button
                  type="button"
                  disabled={!isSpectator}
                  onClick={() => setChatTab('spectator')}
                  className={`rounded-lg border py-1.5 font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${
                    isSpectator || chatTab === 'spectator'
                      ? 'border-[#2CEAA3] bg-[#2CEAA3]/18 text-[#2CEAA3]'
                      : 'border-white/10 bg-[#141824] text-[#C8CDD8]'
                  }`}
                >
                  Spectator Chat
                </button>
              </div>

              <div className="h-36 space-y-1.5 overflow-y-auto rounded-lg border border-white/10 bg-[#0A0C12] p-2">
                {visibleMessages.length === 0 ? (
                  <p className="py-8 text-center text-[11px] text-[#7C8496]">
                    {isSpectator || chatTab === 'spectator'
                      ? 'Spectator lounge chat is strictly separated from seated players.'
                      : 'Table chat is visible only to seated players.'}
                  </p>
                ) : (
                  visibleMessages.map((m) => (
                    <div key={m.messageId} className="leading-snug">
                      <span className="font-semibold text-[#F5C542]">{m.senderName}: </span>
                      <span className="text-[#E7E9EE]">{m.text}</span>
                    </div>
                  ))
                )}
              </div>

              <form onSubmit={handleChatSubmit} className="flex gap-1.5">
                <input
                  type="text"
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder="Send message..."
                  className="flex-1 rounded-lg border border-white/15 bg-[#0A0C12] px-2.5 py-1.5 text-white"
                />
                <button
                  type="submit"
                  aria-label="Send message"
                  className="rounded-lg bg-[#F5C542] px-2.5 py-1.5 text-[#070709] hover:bg-[#ffd45c]"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>

              {online && onSendReaction && (
                <div className="border-t border-white/10 pt-2.5">
                  <div className="mb-1.5 text-[11px] font-semibold text-white">Quick reactions</div>
                  <div className="flex flex-wrap gap-1">
                    {Object.entries(EMOJI_GLYPHS).map(([id, glyph]) => (
                      <button
                        key={id}
                        type="button"
                        aria-label={`Send ${id} reaction`}
                        onClick={() => onSendReaction('emoji', id)}
                        className="rounded border border-white/10 bg-[#141824] px-2 py-1 text-base hover:border-[#F5C542]/50"
                      >
                        {glyph}
                      </button>
                    ))}
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {Object.entries(STICKER_LABELS).map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => onSendReaction('sticker', id)}
                        className="rounded border border-[#F5C542]/25 bg-[#17140D] px-2 py-1 text-[10px] font-bold text-[#F5C542] hover:border-[#F5C542]"
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* TRC gifts: existing catalogue, wallet and ledger. Cosmetic only; never touches the match. */}
              {online && (
                <div className="border-t border-white/10 pt-2.5">
                  <div className="mb-1.5 flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-white">TRC Gifts (cosmetic only)</span>
                    <span className="text-[#7C8496]">Gifts never change the game</span>
                  </div>
                  {onOpenGiftPicker && (
                    <button
                      type="button"
                      data-testid="open-gift-picker"
                      onClick={onOpenGiftPicker}
                      className="mb-2 flex w-full items-center justify-center gap-1.5 rounded-lg bg-[#2CEAA3] py-2 font-bold text-[#070709] hover:bg-[#49f3b4]"
                    >
                      <Gift className="h-4 w-4" />
                      Send a TRC Gift
                    </button>
                  )}
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      aria-pressed={giftsMuted}
                      onClick={onToggleGiftsMuted}
                      className={`rounded border py-1.5 font-semibold ${giftsMuted ? 'border-[#FF4D2E]/50 text-[#FF4D2E]' : 'border-white/10 text-[#C8CDD8]'}`}
                    >
                      {giftsMuted ? 'Gift sounds off' : 'Gift sounds on'}
                    </button>
                    <button
                      type="button"
                      aria-pressed={reduceEffects}
                      onClick={onToggleReduceEffects}
                      className={`rounded border py-1.5 font-semibold ${reduceEffects ? 'border-[#F5C542]/50 text-[#F5C542]' : 'border-white/10 text-[#C8CDD8]'}`}
                    >
                      {reduceEffects ? 'Effects reduced' : 'Full effects'}
                    </button>
                  </div>
                </div>
              )}

              {online && onReportMatch && (
                <div className="border-t border-white/10 pt-2.5">
                  <div className="mb-1 text-[11px] font-semibold text-white">Report a problem</div>
                  <div className="flex gap-1.5">
                    <input
                      type="text"
                      value={reportText}
                      onChange={(e) => setReportText(e.target.value)}
                      maxLength={300}
                      placeholder="What went wrong?"
                      className="flex-1 rounded-lg border border-white/15 bg-[#0A0C12] px-2.5 py-1.5 text-white"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        setReportFeedback(await onReportMatch(reportText).then((e) => e ?? 'Thanks, staff will review this match.'));
                        setReportText('');
                      }}
                      className="rounded-lg border border-white/15 px-2.5 py-1.5 text-[11px] font-semibold hover:bg-white/10"
                    >
                      Report
                    </button>
                  </div>
                  {reportFeedback && <div className="mt-1 text-[11px] text-[#C8CDD8]">{reportFeedback}</div>}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* BOTTOM UNIFIED DOCK */}
      <div className="pointer-events-auto flex flex-col gap-2">
        {isSpectator ? (
          /* Spectator Bottom Bar — ZERO private hands rendered */
          <div className="mx-auto flex w-full max-w-4xl flex-wrap items-center justify-between gap-3 rounded-xl border border-[#2CEAA3]/35 bg-[#0D0F16]/95 px-4 py-3 shadow-2xl">
            <div className="text-xs">
              <div className="font-[family-name:var(--font-trc-display)] text-sm font-bold text-white">
                Watching: {matchMeta.title}
              </div>
              <div className="text-[#9EA4B3]">
                {pub.lastActionSummary} · Private player hands &amp; draw order are strictly hidden.
              </div>
              {joinFeedback && <div className="mt-1 text-[#FF4D2E]">{joinFeedback}</div>}
            </div>

            <div className="flex items-center gap-2">
              {waitlist?.queued ? (
                <div className="flex items-center gap-2">
                  <span className="rounded-lg border border-[#F5C542]/40 bg-[#F5C542]/12 px-3 py-2 text-xs font-semibold text-[#F5C542]">
                    Waiting list #{waitlist.position ?? '–'} (next game)
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      onLeaveWaitlist?.();
                      setJoinFeedback(null);
                    }}
                    className="rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-[#C8CDD8] hover:bg-white/10"
                  >
                    Leave list
                  </button>
                </div>
              ) : waitlist?.available && onJoinWaitlist ? (
                <button
                  type="button"
                  data-testid="join-next-game"
                  onClick={() => setShowJoinModal(true)}
                  className="flex items-center gap-2 rounded-lg bg-[#2CEAA3] px-4 py-2 text-xs font-extrabold text-[#070709] transition hover:bg-[#49f3b4]"
                >
                  <UserPlus className="h-4 w-4" />
                  JOIN NEXT GAME
                </button>
              ) : null}

              <button
                type="button"
                onClick={onExitToLobby}
                className="flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-white hover:bg-white/10"
              >
                <Home className="h-4 w-4" />
                Lobby
              </button>
            </div>
          </div>
        ) : (
          /* Seated Player Dock */
          <div className="mx-auto flex w-full max-w-5xl flex-col gap-2 rounded-xl border border-[#F5C542]/30 bg-[#0D0F16]/94 px-3.5 py-2.5 shadow-2xl">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                {localPublicPlayer?.profilePhotoUrl ? (
                  <img src={localPublicPlayer.profilePhotoUrl} alt="" className="h-7 w-7 rounded-full border border-white/20 object-cover" />
                ) : (
                  <span className="flex h-7 w-7 items-center justify-center rounded-full border border-white/15 bg-[#17221D] text-[10px] font-bold text-white">
                    {(localPublicPlayer?.username ?? localPlayer?.displayName ?? 'You').slice(0, 2).toUpperCase()}
                  </span>
                )}
                <span className="font-[family-name:var(--font-trc-display)] font-bold text-white">
                  {localPublicPlayer?.username ? `@${localPublicPlayer.username}` : localPlayer?.displayName ?? 'You'}
                </span>
                <span className="font-mono text-[#F5C542] tabular-nums">
                  {localPlayer?.hand.length ?? 0} Cards
                </span>
                <span className="hidden text-[#9EA4B3] sm:inline">· {pub.lastActionSummary}</span>
              </div>

              <div className="flex items-center gap-2">
                {localPlayer && localPlayer.hand.length <= 2 && !localPlayer.announcedLastCard && (
                  <button
                    type="button"
                    onClick={onAnnounceLastCard}
                    className="rounded-lg bg-[#FF4D2E] px-3 py-1.5 text-xs font-extrabold text-white transition hover:bg-[#ff664b]"
                  >
                    Call Last Card! [L]
                  </button>
                )}

                <button
                  type="button"
                  disabled={!isLocalTurn || !legalMoves?.canDraw}
                  onClick={onDrawCard}
                  className={`rounded-lg px-3.5 py-1.5 text-xs font-bold transition ${
                    isLocalTurn && legalMoves?.canDraw
                      ? 'bg-[#F5C542] text-[#070709] hover:bg-[#ffd45c]'
                      : 'cursor-not-allowed border border-white/10 bg-white/5 text-[#6D7486]'
                  }`}
                >
                  {pub.pendingPenalty.accumulatedCards > 0
                    ? `Pick ${pub.pendingPenalty.accumulatedCards} from Market`
                    : 'Go Market (Draw)'}
                </button>
              </div>
            </div>

            {/* Interactive Hand Rail (mirrors 3D raycasted hand for touch/mobile & accessibility) */}
            <div className="flex items-end gap-1.5 overflow-x-auto pb-0.5 pt-1">
              {localPlayer?.hand.map((card) => (
                <CardFacePill
                  key={card.id}
                  card={card}
                  playable={isLocalTurn && playableSet.has(card.id)}
                  onClick={() => onPlayCard(card.id)}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* JOIN NEXT ROUND MODAL (Spectator) */}
      {showJoinModal && isSpectator && (
        <div
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Join Next Round Request"
        >
          <div className="w-full max-w-md rounded-xl border border-[#2CEAA3]/40 bg-[#0D0F16] p-5 text-xs text-[#E7E9EE] shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-[family-name:var(--font-trc-display)] text-lg font-bold text-white">
                Join the Next Game
              </h3>
              <button
                type="button"
                onClick={() => setShowJoinModal(false)}
                className="rounded p-1 text-[#9EA4B3] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <p className="mb-3 leading-relaxed text-[#9EA4B3]">
              Spectators never enter mid-hand. Seats are offered first-come, first-served when this
              game finishes and the table opens again.
            </p>

            {matchMeta.buyInAmount > 0 && (
              <div className="mb-3 rounded-lg border border-[#F5C542]/30 bg-[#17140D] p-3">
                <div className="font-semibold text-[#F5C542]">
                  Paid table buy-in: {matchMeta.buyInAmount.toLocaleString()} TRC Coin
                </div>
                <div className="mt-1 text-[11px] text-[#C8CDD8]">
                  A fixed 10% platform commission applies to the pool. Your buy-in is reserved only when a seat is
                  actually offered to you, never while you wait.
                </div>
                <label className="mt-2 flex items-center gap-2 text-white">
                  <input
                    type="checkbox"
                    checked={joinTermsConfirmed}
                    onChange={(e) => setJoinTermsConfirmed(e.target.checked)}
                    className="accent-[#F5C542]"
                  />
                  <span>I confirm the buy-in and prize-sharing terms.</span>
                </label>
              </div>
            )}

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowJoinModal(false)}
                className="rounded-lg border border-white/15 px-3 py-2 text-[#C8CDD8]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const err = (await onJoinWaitlist?.(joinTermsConfirmed)) ?? null;
                  setJoinFeedback(err);
                  if (!err) setShowJoinModal(false);
                }}
                className="rounded-lg bg-[#2CEAA3] px-4 py-2 font-bold text-[#070709]"
              >
                Join the list
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PAUSE MODAL */}
      {paused && pub.phase !== 'match_over' && pub.phase !== 'round_over' && (
        <div
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/78 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Game Paused"
        >
          <div className="w-full max-w-sm rounded-xl border border-[#F5C542]/40 bg-[#0D0F16] p-6 text-center shadow-2xl">
            <h3 className="font-[family-name:var(--font-trc-display)] text-2xl font-bold text-white">{online ? 'Match Menu' : 'Match Paused'}</h3>
            <p className="mt-1 text-xs text-[#9EA4B3]">{matchMeta.title}</p>
            {online && (
              <p className="mt-1 text-[11px] text-[#FFB4A6]">
                Online tables cannot be paused: the turn clock keeps running for everyone.
              </p>
            )}
            <div className="mt-5 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={onTogglePause}
                className="flex items-center justify-center gap-2 rounded-lg bg-[#F5C542] px-4 py-2.5 text-sm font-bold text-[#070709] hover:bg-[#ffd45c]"
              >
                <Play className="h-4 w-4" />
                Resume Match
              </button>
              {online ? (
                !isSpectator &&
                onResign && (
                  <button
                    type="button"
                    data-testid="resign-button"
                    onClick={() => {
                      if (!confirmResign) {
                        setConfirmResign(true);
                        return;
                      }
                      setConfirmResign(false);
                      onResign();
                    }}
                    className="flex items-center justify-center gap-2 rounded-lg border border-[#FF4D2E]/50 bg-[#FF4D2E]/10 px-4 py-2.5 text-sm font-semibold text-[#FF8A75] hover:bg-[#FF4D2E]/20"
                  >
                    {confirmResign
                      ? matchMeta.buyInAmount > 0
                        ? 'Tap again: resign and forfeit my stake'
                        : 'Tap again to confirm resigning'
                      : 'Resign match'}
                  </button>
                )
              ) : (
                <button
                  type="button"
                  onClick={onPlayAgain}
                  className="flex items-center justify-center gap-2 rounded-lg border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/10"
                >
                  <RotateCcw className="h-4 w-4" />
                  Restart Table
                </button>
              )}
              <button
                type="button"
                onClick={onExitToLobby}
                className="flex items-center justify-center gap-2 rounded-lg border border-white/15 px-4 py-2.5 text-sm font-semibold text-[#C8CDD8] hover:bg-white/5"
              >
                <Home className="h-4 w-4" />
                Return to Arena Lobby
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CANCELLED / ABANDONED: the server already returned every stake */}
      {matchMeta.terminated && (
        <div
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Match closed"
        >
          <div className="w-full max-w-sm rounded-xl border border-[#F5C542]/50 bg-[#0D0F16] p-6 text-center shadow-2xl">
            <h3 className="font-[family-name:var(--font-trc-display)] text-xl font-extrabold text-white">
              {matchMeta.terminated === 'cancelled' ? 'Match cancelled' : 'Match abandoned'}
            </h3>
            <p className="mt-2 text-xs text-[#C8CDD8]">
              {matchMeta.buyInAmount > 0
                ? 'No result was recorded. Every buy-in was returned to its wallet by the TRC ledger.'
                : 'No result was recorded.'}
            </p>
            <button
              type="button"
              onClick={onExitToLobby}
              className="mt-4 w-full rounded-lg bg-[#F5C542] px-4 py-2.5 text-sm font-bold text-[#070709] hover:bg-[#ffd45c]"
            >
              Back to WHOT ARENA
            </button>
          </div>
        </div>
      )}

      {/* ROUND OVER / MATCH OVER MODAL */}
      {(pub.phase === 'round_over' || pub.phase === 'match_over') && (
        <div
          className="pointer-events-auto fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4"
          role="dialog"
          aria-modal="true"
          aria-label={pub.phase === 'match_over' ? 'Match Complete' : 'Round Complete'}
        >
          <div className="w-full max-w-md rounded-xl border border-[#F5C542]/50 bg-[#0D0F16] p-6 shadow-2xl">
            <div className="text-center">
              <div className="text-xs font-bold uppercase tracking-widest text-[#F5C542]">
                {pub.phase === 'match_over' ? 'Check Up — Match Complete' : `Round ${pub.roundNumber} Complete`}
              </div>
              <h3 className="mt-1 font-[family-name:var(--font-trc-display)] text-2xl font-extrabold text-white">
                {pub.players.find((p) => p.id === (pub.matchWinnerId ?? pub.roundWinnerId))
                  ?.displayName ?? 'Winner'}{' '}
                Wins!
              </h3>
              {matchMeta.prizePoolSummary && pub.phase === 'match_over' && (
                <p className="mt-1 text-xs text-[#2CEAA3]">{matchMeta.prizePoolSummary}</p>
              )}
            </div>

            <div className="mt-4 divide-y divide-white/10 rounded-lg border border-white/10 bg-[#121622] px-3 text-xs">
              {pub.players
                .slice()
                .sort((a, b) => a.matchScore - b.matchScore || a.cardCount - b.cardCount)
                .map((p, idx) => (
                  <div key={p.id} className="flex items-center justify-between py-2.5">
                    <span className="font-semibold text-white">
                      <span className="mr-2 font-mono text-[#F5C542]">#{idx + 1}</span>
                      {p.displayName}
                    </span>
                    <span className="font-mono tabular-nums text-[#C8CDD8]">
                      {p.cardCount} cards · {p.matchScore} pts
                      {matchMeta.payouts && pub.phase === 'match_over' && (matchMeta.payouts[p.id] ?? 0) > 0 && (
                        <strong className="ml-2 text-[#2CEAA3]">+{matchMeta.payouts[p.id].toLocaleString()} TRC</strong>
                      )}
                    </span>
                  </div>
                ))}
            </div>
            {online && pub.phase === 'match_over' && matchMeta.buyInAmount > 0 && (
              <p data-testid="settlement-status" className="mt-2 text-center text-[11px] text-[#9EA4B3]">
                {matchMeta.settlementStatus === 'settled'
                  ? 'Prizes paid to winners through the TRC ledger (10% commission applied).'
                  : 'Settling prizes through the TRC ledger… this can take a moment and is safe to leave.'}
              </p>
            )}

            <div className="mt-5 flex flex-col gap-2">
              {pub.phase === 'round_over' ? (
                <button
                  type="button"
                  data-start="true"
                  onClick={onStartNextRound}
                  className="rounded-lg bg-[#F5C542] px-4 py-2.5 text-sm font-bold text-[#070709] hover:bg-[#ffd45c]"
                >
                  Deal Round {pub.roundNumber + 1}
                </button>
              ) : (
                <>
                  {onPlayNextAiLevel &&
                    !isSpectator &&
                    pub.matchWinnerId === localPlayerId &&
                    matchMeta.aiLevel &&
                    matchMeta.aiLevel < 20 && (
                      <button
                        type="button"
                        onClick={onPlayNextAiLevel}
                        className="rounded-lg bg-[#2CEAA3] px-4 py-2.5 text-sm font-bold text-[#070709] hover:bg-[#49f3b4]"
                      >
                        Challenge Unlocked AI Level {matchMeta.aiLevel + 1}
                      </button>
                    )}
                  <button
                    type="button"
                    data-start="true"
                    onClick={onPlayAgain}
                    className="rounded-lg bg-[#F5C542] px-4 py-2.5 text-sm font-bold text-[#070709] hover:bg-[#ffd45c]"
                  >
                    {online ? 'Find Another Match' : 'Play Again'}
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={onExitToLobby}
                className="rounded-lg border border-white/15 px-4 py-2 text-xs font-semibold text-[#C8CDD8] hover:bg-white/5"
              >
                Return to WHOT ARENA Lobby
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
