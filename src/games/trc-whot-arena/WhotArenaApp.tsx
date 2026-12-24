'use client';

/**
 * TRC WHOT ARENA — application shell.
 *
 * Two clearly separated modes share one 3D lounge:
 *  - PRACTICE: offline one-on-one practice against the five-level computer. Free, local, no results, no wallet, no prizes.
 *  - ONLINE: server-authoritative tables (quick match, rooms, competitions, tournaments, spectating). The browser sends
 *    intents; the server owns shuffles, rules, timers, escrow and settlement and returns a per-viewer projection.
 *
 * TRC owns identity, wallet/ledger, gifts, moderation and ads. Nothing in this file mints, moves or displays a balance.
 */

import Link from 'next/link';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Bot,
  Calendar,
  Coins,
  Compass,
  Eye,
  LayoutGrid,
  Megaphone,
  Palette,
  Play,
  PlusCircle,
  SlidersHorizontal,
  Sparkles,
  Trophy,
  UserCircle2,
  Users,
  X,
} from 'lucide-react';
import { GiftPickerModal } from '@/components/gifts/GiftPickerModal';
import { GiftStageOverlayHost } from '@/components/gifts/GiftStageOverlayHost';
import { GameViewSwitch, useGameViewPreference } from '@/components/games/GameViewPreference';
import { useLiveGamePresence } from '@/components/games/LiveGamePresence';
import { AvatarPreview3D } from '@/games/trc-whot-arena/components/AvatarPreview3D';
import { CardThemeGallery3D } from '@/games/trc-whot-arena/components/CardThemeGallery3D';
import { LeaderboardPanel, QuickMatchPanel, RequestsPanel, RoomsPanel, TournamentsPanel } from '@/games/trc-whot-arena/components/ArenaOnlinePanels';
import { MatchHUD, type ActiveMatchMeta, type WaitlistState } from '@/games/trc-whot-arena/components/MatchHUD';
import { WhotTable2D } from '@/games/trc-whot-arena/components/WhotTable2D';
import { SoloSetupModal, type SoloLaunchConfig } from '@/games/trc-whot-arena/components/SoloSetupModal';
import { WhotRuleStudio } from '@/games/trc-whot-arena/components/WhotRuleStudio';
import {
  AdPlaylistController,
  HOUSE_AD_CAMPAIGNS,
  mapServerCampaigns,
  type TRCAdCampaign,
} from '@/games/trc-whot-arena/game/advertising/adController';
import {
  DEFAULT_ANNOUNCER_PHRASES,
  VoiceAnnouncerManager,
  type AnnouncerPreferences,
  type AnnouncerVoiceGender,
  type QueuedAnnouncement,
} from '@/games/trc-whot-arena/game/announcer/announcerManager';
import { WhotSoundEngine, type AudioChannelSettings } from '@/games/trc-whot-arena/game/audio/soundEngine';
import {
  defaultLocalProfile,
  loadLocalPlayerProfile,
  reportAdTelemetry,
  saveLocalPlayerProfile,
  whotApi,
  type GraphicsQualityMode,
  type LocalPlayerProfile,
  type WhotConfig,
  type WhotProfile,
} from '@/games/trc-whot-arena/game/network/trcNetworkAdapter';
import { useOnlineMatch } from '@/games/trc-whot-arena/game/network/useOnlineMatch';
import { reactionText } from '@/games/trc-whot-arena/game/social/socialAdapter';
import { WhotLoungeScene3D, type CameraPresetId } from '@/games/trc-whot-arena/game/table/loungeScene3D';
import { computeAIMoveForMatch } from '@/lib/games/whot/ai/whotAI';
import { NIGERIAN_AVATAR_REGISTRY, getAvatarById, type AvatarCustomisationState } from '@/lib/games/whot/avatars/registry';
import { SHAPE_LABELS, getCardTheme, type CardThemeId, type PlayableShape } from '@/lib/games/whot/cards/catalogue';
import {
  applyPlayerAction,
  createWhotMatch,
  getLegalMoves,
  type PlayerSeatConfig,
  type WhotGameEvent,
  type WhotMatchState,
} from '@/lib/games/whot/engine/whotEngine';
import type { TableThemeId } from '@/lib/games/whot/marketplace/rooms';
import { unlockAvatarStylePack } from '@/lib/games/whot/progression/missionsAndAchievements';
import { BUILTIN_RULESETS, TRC_WHOT_STANDARD_V1 } from '@/lib/games/whot/rulesets/presets';
import type { WhotRuleset } from '@/lib/games/whot/rulesets/types';
import { toSpectatorProjection, type WhotPlayerPublicIdentity } from '@/lib/games/whot/spectator/projection';

type ScreenMode = 'title' | 'lobby' | 'playing';
type ActiveModal =
  | 'none'
  | 'solo_ai'
  | 'friendly'
  | 'quick_match'
  | 'rooms'
  | 'create_room'
  | 'create_challenge'
  | 'competitions'
  | 'watch_live'
  | 'requests'
  | 'tournament'
  | 'leaderboards'
  | 'my_stats'
  | 'rule_studio'
  | 'avatar_studio'
  | 'card_gallery';

const PRACTICE_OPPONENTS: { name: string; avatarId: string }[] = [
  { name: 'Chief Adewale', avatarId: 'yoruba_male_adewale' },
  { name: 'Funmilayo K.', avatarId: 'yoruba_female_funmilayo' },
  { name: 'Alhaji Ibrahim', avatarId: 'hausa_male_ibrahim' },
  { name: 'Hajiya Amina', avatarId: 'hausa_female_amina' },
  { name: 'Ogbuefi Emeka', avatarId: 'igbo_male_emeka' },
  { name: 'Lolo Ngozi', avatarId: 'igbo_female_ngozi' },
];

function createShowcaseMatch(profile: LocalPlayerProfile): WhotMatchState {
  const seats: PlayerSeatConfig[] = [
    { id: profile.userId, displayName: profile.displayName, avatarId: profile.selectedAvatarId, kind: 'human' },
    ...PRACTICE_OPPONENTS.slice(0, 3).map((o, i) => ({ id: `ai_opp_${i + 1}`, displayName: o.name, avatarId: o.avatarId, kind: 'computer' as const, aiLevel: 1 })),
  ];
  return createWhotMatch({ matchId: `trc_showcase_${Date.now()}`, seed: 20261216, ruleset: TRC_WHOT_STANDARD_V1, cardTheme: profile.preferredCardTheme, seats });
}

function syncUrl(path: string): void {
  try {
    if (typeof window !== 'undefined' && window.location.pathname.startsWith('/games/whot-arena') && window.location.pathname + window.location.search !== path) {
      window.history.replaceState(window.history.state, '', path);
    }
  } catch {
    /* URL sync is a convenience only */
  }
}

function surfaceFor(screen: ScreenMode, phase: string | undefined): 'waiting_room' | 'round_break' | 'results' | null {
  if (screen !== 'playing') return 'waiting_room';
  if (phase === 'round_over') return 'round_break';
  if (phase === 'match_over') return 'results';
  return null; // never a sponsor during a live hand
}

export type WhotArenaInitial =
  | { view: 'lobby' }
  | { view: 'quick' | 'rooms' | 'tournaments' | 'leaderboard' | 'stats'; roomRef?: string; tournamentId?: string; code?: string }
  | { view: 'match'; matchId: string; code?: string };

export default function WhotArenaApp({ initial }: { initial?: WhotArenaInitial } = {}) {
  const [profile, setProfile] = useState<LocalPlayerProfile>(() => defaultLocalProfile());
  const [account, setAccount] = useState<'loading' | { userId: string; displayName: string } | null>('loading');
  const [config, setConfig] = useState<WhotConfig | null>(null);
  const [serverProfile, setServerProfile] = useState<WhotProfile | null>(null);
  const [screen, setScreen] = useState<ScreenMode>('title');
  const [modal, setModal] = useState<ActiveModal>('none');
  const [tableTheme, setTableTheme] = useState<TableThemeId>('obsidian_gold');
  const [paused, setPaused] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPresetId>('title_orbit');
  const { mode: whotViewMode, choose: setWhotViewMode } = useGameViewPreference('whot', '3d');

  // Practice (offline) match
  const [matchState, setMatchState] = useState<WhotMatchState>(() => createShowcaseMatch(defaultLocalProfile()));
  const [practiceMeta, setPracticeMeta] = useState<{ title: string; aiLevel?: number }>({ title: 'TRC Lagos Lounge' });

  // Online match
  const [onlineMatchId, setOnlineMatchId] = useState<string | null>(null);
  const [onlineCode, setOnlineCode] = useState<string | undefined>(undefined);
  const [deepRoom, setDeepRoom] = useState<{ ref: string; code?: string } | null>(null);
  const [deepTournament, setDeepTournament] = useState<string | null>(null);
  const [giftOpen, setGiftOpen] = useState(false);
  const [giftsMuted, setGiftsMuted] = useState(false);
  const [reduceEffects, setReduceEffects] = useState(false);
  const [waitlist, setWaitlist] = useState<WaitlistState | null>(null);
  const [reactionToast, setReactionToast] = useState<string | null>(null);
  const reactionTimer = useRef<number | null>(null);

  // Audio, announcer, ads
  const announcerRef = useRef<VoiceAnnouncerManager | null>(null);
  if (!announcerRef.current) announcerRef.current = new VoiceAnnouncerManager('player');
  const soundRef = useRef<WhotSoundEngine | null>(null);
  if (!soundRef.current) soundRef.current = new WhotSoundEngine();
  const houseAdsRef = useRef<AdPlaylistController | null>(null);
  if (!houseAdsRef.current) houseAdsRef.current = new AdPlaylistController(HOUSE_AD_CAMPAIGNS);
  const sponsorAdsRef = useRef<AdPlaylistController | null>(null);
  const [announcerPrefs, setAnnouncerPrefs] = useState<AnnouncerPreferences>(() => announcerRef.current!.getPreferences());
  const [audioSettings, setAudioSettings] = useState<AudioChannelSettings>(() => soundRef.current!.getSettings());
  const [latestAnnouncement, setLatestAnnouncement] = useState<QueuedAnnouncement | null>(null);

  // 3D scene
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<WhotLoungeScene3D | null>(null);
  const onAdClickRef = useRef<() => void>(() => {});
  const activeAdRef = useRef<TRCAdCampaign | null>(null);
  const processedPracticeEvents = useRef(0);
  const settledRef = useRef<Set<string>>(new Set());
  const reactionTargetRef = useRef<(userId: string) => string>(() => 'Player');

  useLiveGamePresence("whot", screen === "playing");
  const isOnline = screen === 'playing' && onlineMatchId !== null;
  // The lounge remains the default shell outside a live match; during a match only the chosen renderer is mounted.
  const shouldRender3D = screen !== 'playing' || whotViewMode === '3d';

  // ── Engine events → announcer / SFX / avatar reactions (never replays history) ──
  const processEvents = useCallback((fresh: readonly WhotGameEvent[]) => {
    if (fresh.length === 0) return;
    const ann = announcerRef.current!;
    const sfx = soundRef.current!;
    const say = (evt: WhotGameEvent, type: string, phrase: string, priority: 'high' | 'celebration' = 'high') =>
      ann.enqueue({ eventId: evt.eventId, eventType: type, phrase, priority });
    for (const evt of fresh) {
      switch (evt.type) {
        case 'CardPlayed': {
          const num = Number(evt.payload.number ?? 0);
          sfx.playCardPlay([1, 2, 5, 8, 14, 20].includes(num));
          if (evt.actorId) sceneRef.current?.setAvatarReaction(evt.actorId, 'react_card');
          if (num === 20) {
            sfx.playWhotFanfare();
            say(evt, 'whot', DEFAULT_ANNOUNCER_PHRASES.whot);
          }
          break;
        }
        case 'WhotShapeDeclared': {
          const shape = evt.payload.shape as PlayableShape | undefined;
          if (shape) say(evt, 'whot_shape', `I need ${SHAPE_LABELS[shape].nigerian}!`);
          break;
        }
        case 'PenaltyAccumulated': {
          const pType = evt.payload.penaltyType as string;
          const total = Number(evt.payload.accumulatedCards ?? 2);
          say(
            evt,
            pType,
            pType === 'pick_three'
              ? total > 3
                ? `Pick Three! Stack is now ${total}!`
                : DEFAULT_ANNOUNCER_PHRASES.pick_three
              : total > 2
              ? `Pick Two! Stack is now ${total}!`
              : DEFAULT_ANNOUNCER_PHRASES.pick_two
          );
          break;
        }
        case 'HoldOnTriggered':
          say(evt, 'hold_on', DEFAULT_ANNOUNCER_PHRASES.hold_on);
          break;
        case 'PlayerSuspended':
          say(evt, 'suspension', DEFAULT_ANNOUNCER_PHRASES.suspension);
          if (typeof evt.payload.suspendedPlayerId === 'string') sceneRef.current?.setAvatarReaction(evt.payload.suspendedPlayerId, 'disappointed');
          break;
        case 'GeneralMarketTriggered':
          say(evt, 'general_market', DEFAULT_ANNOUNCER_PHRASES.general_market);
          break;
        case 'CardsDrawn':
          sfx.playCardDraw();
          break;
        case 'LastCardAnnounced':
          say(evt, 'last_card', DEFAULT_ANNOUNCER_PHRASES.last_card);
          if (evt.actorId) sceneRef.current?.setAvatarReaction(evt.actorId, 'celebrating');
          break;
        case 'CheckUpDeclared':
          sfx.playVictoryChord();
          say(evt, 'check_up', DEFAULT_ANNOUNCER_PHRASES.check_up, 'celebration');
          if (evt.actorId) sceneRef.current?.setAvatarReaction(evt.actorId, 'victory');
          break;
        case 'MatchEnded':
          sfx.playVictoryChord();
          say(evt, 'round_winner', DEFAULT_ANNOUNCER_PHRASES.round_winner, 'celebration');
          break;
        default:
          break;
      }
    }
  }, []);

  const showReaction = useCallback((text: string) => {
    setReactionToast(text);
    if (reactionTimer.current) window.clearTimeout(reactionTimer.current);
    reactionTimer.current = window.setTimeout(() => setReactionToast(null), 2600);
  }, []);

  const online = useOnlineMatch({
    matchId: onlineMatchId,
    code: onlineCode,
    onFreshEvents: (events) => processEvents(events),
    onReaction: (userId, kind, id) => {
      sceneRef.current?.setAvatarReaction(userId, 'celebrating');
      showReaction(`${reactionTargetRef.current(userId)}: ${reactionText(kind, id)}`);
    },
    muteChat: serverProfile?.muteChat,
  });
  const snap = online.snapshot;
  reactionTargetRef.current = (uid) => snap?.match.players.find((p) => p.userId === uid)?.displayName ?? 'Player';

  // ── Derived view state ──
  const displayState: WhotMatchState = isOnline && snap ? snap.state : matchState;
  const localPlayerId = isOnline && snap ? snap.youUserId : profile.userId;
  const isSpectator = isOnline && snap ? snap.role === 'spectator' : false;

  const legalMoves = useMemo(() => {
    if (screen !== 'playing' || isSpectator) return null;
    if (isOnline) return snap?.legal ?? null;
    if (matchState.phase !== 'playing') return null;
    const active = matchState.players[matchState.activePlayerIndex];
    if (!active || active.id !== profile.userId) return null;
    return getLegalMoves(matchState, profile.userId);
  }, [screen, isSpectator, isOnline, snap, matchState, profile.userId]);

  const playerIdentities = useMemo(() => {
    const identities: Record<string, WhotPlayerPublicIdentity> = {};
    for (const player of snap?.match.players ?? []) {
      identities[player.userId] = {
        username: player.username ?? null,
        profilePhotoUrl: player.profilePhotoUrl ?? null,
      };
    }
    if (account !== 'loading' && account) {
      identities[account.userId] = {
        username: serverProfile?.username ?? null,
        profilePhotoUrl: serverProfile?.profilePhotoUrl ?? null,
      };
    }
    return identities;
  }, [snap?.match.players, account, serverProfile]);
  const spectatorProjection = useMemo(
    () => toSpectatorProjection(displayState, 0, playerIdentities),
    [displayState, playerIdentities]
  );

  const matchMeta: ActiveMatchMeta = useMemo(() => {
    if (isOnline && snap) {
      const m = snap.match;
      const payouts: Record<string, number> = {};
      for (const s of m.result?.standings ?? []) if (s.prizeTrc > 0) payouts[s.userId] = s.prizeTrc;
      return {
        title: snap.spectatorCount > 0 ? `${m.title} · ${snap.spectatorCount} watching` : m.title,
        buyInAmount: m.stakeTrc,
        prizePoolSummary: m.prize?.isPaid ? `Prize pool ${m.prize.netPrizePool.toLocaleString()} TRC (10% TRC commission applied)` : undefined,
        isTournament: m.kind === 'tournament',
        isSpectator: snap.role === 'spectator',
        mode: 'online',
        payouts,
        settlementStatus: m.settlementStatus,
        terminated: m.status === 'cancelled' ? 'cancelled' : m.status === 'abandoned' ? 'abandoned' : null,
      };
    }
    return { title: practiceMeta.title, buyInAmount: 0, aiLevel: practiceMeta.aiLevel, isSpectator: false, mode: 'practice' };
  }, [isOnline, snap, practiceMeta]);

  const turnDeadlineAt = useMemo(() => {
    if (!isOnline || !snap || snap.match.turnDeadlineAt == null) return null;
    return snap.match.turnDeadlineAt - (snap.serverTime - Date.now());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOnline, snap?.match.turnDeadlineAt, snap?.serverTime]);

  const allRulesets = useMemo<WhotRuleset[]>(() => [...BUILTIN_RULESETS, ...profile.savedRulesets], [profile.savedRulesets]);

  // ── Boot: account, config, preferences, billboard playlist ──
  useEffect(() => {
    setProfile(loadLocalPlayerProfile());
    let live = true;
    void whotApi.config().then((r) => {
      if (live && r.ok) setConfig(r as unknown as WhotConfig);
    });
    void whotApi.profile().then((r) => {
      if (!live) return;
      if (!r.ok) return setAccount(null);
      const p = r as unknown as WhotProfile;
      setServerProfile(p);
      setAccount({ userId: p.userId, displayName: p.displayName });
      setGiftsMuted(p.muteGifts);
      setReduceEffects(p.reduceEffects);
      setProfile((prev) => ({
        ...prev,
        userId: p.userId,
        displayName: p.displayName,
        selectedAvatarId: NIGERIAN_AVATAR_REGISTRY.some((a) => a.avatarId === p.avatarId) ? p.avatarId : prev.selectedAvatarId,
        preferredCardTheme: (p.cardTheme as CardThemeId) || prev.preferredCardTheme,
        graphicsQuality: p.graphics ?? prev.graphicsQuality,
        highestUnlockedAiLevel: Math.max(1, Math.min(5, p.highestAiLevel ?? prev.highestUnlockedAiLevel)),
        aiPracticeProgress: p.aiPracticeProgress ?? prev.aiPracticeProgress,
      }));
    });
    void whotApi.ads().then((r) => {
      if (!live || !r.ok || r.campaigns.length === 0) return;
      sponsorAdsRef.current = new AdPlaylistController(mapServerCampaigns(r.campaigns));
    });
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (account !== 'loading') saveLocalPlayerProfile(profile);
  }, [profile, account]);

  const savePrefs = useCallback(
    (patch: Parameters<typeof whotApi.updatePreferences>[0]) => {
      if (account && account !== 'loading') void whotApi.updatePreferences(patch);
    },
    [account]
  );

  // Resume a live table after refresh/reconnect.
  const resumeId = serverProfile?.activeMatchId ?? null;

  // Announcer captions
  useEffect(() => {
    return announcerRef.current!.subscribe((latest) => {
      setLatestAnnouncement(latest);
      if (latest) window.setTimeout(() => setLatestAnnouncement((cur) => (cur?.eventId === latest.eventId ? null : cur)), 2600);
    });
  }, []);

  useEffect(() => {
    document.body.dataset.state = screen !== 'playing' ? 'title' : paused ? 'paused' : displayState.phase === 'match_over' ? 'gameover' : 'playing';
  }, [screen, paused, displayState.phase]);

  // ── Practice actions (local engine) ──
  const practiceAct = useCallback(
    (build: (s: WhotMatchState) => Parameters<typeof applyPlayerAction>[1] | null) => {
      setMatchState((prev) => {
        const action = build(prev);
        return action ? applyPlayerAction(prev, action) : prev;
      });
    },
    []
  );

  const handlePlayCard = useCallback(
    (cardId: string) => {
      if (paused || isSpectator) return;
      soundRef.current?.unlock();
      if (isOnline) return void online.playCard(cardId);
      practiceAct((s) => (s.phase === 'playing' && s.players[s.activePlayerIndex]?.id === profile.userId ? { type: 'play_card', playerId: profile.userId, cardId } : null));
    },
    [paused, isSpectator, isOnline, online, practiceAct, profile.userId]
  );
  const handleDrawCard = useCallback(() => {
    if (paused || isSpectator) return;
    soundRef.current?.unlock();
    if (isOnline) return void online.drawCard();
    practiceAct((s) => (s.phase === 'playing' && s.players[s.activePlayerIndex]?.id === profile.userId ? { type: 'draw_card', playerId: profile.userId } : null));
  }, [paused, isSpectator, isOnline, online, practiceAct, profile.userId]);
  const handleDeclareWhotShape = useCallback(
    (shape: PlayableShape) => {
      if (paused || isSpectator) return;
      if (isOnline) return void online.declareShape(shape);
      practiceAct(() => ({ type: 'declare_whot_shape', playerId: profile.userId, shape }));
    },
    [paused, isSpectator, isOnline, online, practiceAct, profile.userId]
  );
  const handleAnnounceLastCard = useCallback(() => {
    if (paused || isSpectator || screen !== 'playing') return;
    if (isOnline) return void online.announceLastCard();
    practiceAct(() => ({ type: 'announce_last_card', playerId: profile.userId }));
  }, [paused, isSpectator, screen, isOnline, online, practiceAct, profile.userId]);
  const handleStartNextRound = useCallback(() => {
    if (isOnline) return void online.startNextRound();
    practiceAct(() => ({ type: 'start_next_round' }));
  }, [isOnline, online, practiceAct]);

  const playCardRef = useRef(handlePlayCard);
  const drawCardRef = useRef(handleDrawCard);
  playCardRef.current = handlePlayCard;
  drawCardRef.current = handleDrawCard;

  // ── Mount the selected 3D renderer only; 2D and 3D share the same match state. ──
  useEffect(() => {
    if (!shouldRender3D) return;
    const el = canvasMountRef.current;
    if (!el) return;
    const scene = new WhotLoungeScene3D(el, {
      onPlayCardClick: (cardId) => playCardRef.current(cardId),
      onDrawMarketClick: () => drawCardRef.current(),
      onAdScreenClick: () => onAdClickRef.current(),
    });
    sceneRef.current = scene;
    return () => {
      scene.dispose();
      if (sceneRef.current === scene) sceneRef.current = null;
    };
  }, [shouldRender3D]);

  // Billboard: sponsors only on breaks/results/lobby (never during a live hand), house promos otherwise.
  const surfaceRef = useRef<ReturnType<typeof surfaceFor>>('waiting_room');
  surfaceRef.current = surfaceFor(screen, displayState.phase);
  const lastShownRef = useRef<string>('');
  useEffect(() => {
    const show = (c: TRCAdCampaign) => {
      activeAdRef.current = c;
      sceneRef.current?.setAdClickable(!c.isHouseCreative && Boolean(c.targetUrl));
      sceneRef.current?.updateAdCampaign(c, soundRef.current?.getSettings().adVideoMuted ?? true);
    };
    onAdClickRef.current = () => {
      const c = activeAdRef.current;
      const surface = surfaceRef.current;
      if (!c || c.isHouseCreative || !c.targetUrl || !surface) return;
      reportAdTelemetry(c.campaignId, surface, 'click');
      window.open(c.targetUrl, '_blank', 'noopener,noreferrer');
    };
    const timer = window.setInterval(() => {
      const surface = surfaceRef.current;
      const sponsors = sponsorAdsRef.current;
      const useSponsor = Boolean(surface && sponsors && sponsors.getPlaylist().length > 0);
      const ctrl = useSponsor ? sponsors! : houseAdsRef.current!;
      const res = ctrl.tick(1);
      const key = `${useSponsor ? 's' : 'h'}:${res.active.campaignId}`;
      if (res.changed || key !== lastShownRef.current) {
        lastShownRef.current = key;
        show(res.active);
        if (useSponsor && !res.active.isHouseCreative && surface && document.visibilityState === 'visible') {
          reportAdTelemetry(res.active.campaignId, surface, 'impression');
        }
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  // ── Sync state into the scene ──
  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    if (isOnline && !snap) return;
    scene.setLocalPlayerId(localPlayerId);
    scene.syncMatchState(displayState, legalMoves?.playableCardIds ?? [], screen === 'playing' && isSpectator, playerIdentities);
  }, [displayState, legalMoves, screen, isSpectator, isOnline, snap, localPlayerId, playerIdentities, shouldRender3D]);

  // Practice events (online events arrive through the hook, already de-duplicated).
  useEffect(() => {
    if (isOnline) return;
    const events = matchState.events;
    if (events.length <= processedPracticeEvents.current) return;
    const fresh = events.slice(processedPracticeEvents.current);
    processedPracticeEvents.current = events.length;
    if (screen === 'playing') processEvents(fresh);
  }, [matchState.events, isOnline, screen, processEvents]);

  useEffect(() => {
    if (screen !== 'title') return;
    setMatchState((prev) => {
      if (!prev.players.some((p) => p.id === profile.userId && p.avatarId !== profile.selectedAvatarId)) return prev;
      return {
        ...prev,
        players: prev.players.map((p) => (p.id === profile.userId ? { ...p, avatarId: profile.selectedAvatarId } : p)),
      };
    });
  }, [screen, profile.userId, profile.selectedAvatarId]);

  useEffect(() => void sceneRef.current?.setCameraPreset(cameraPreset), [cameraPreset]);
  useEffect(() => void sceneRef.current?.setCardTheme(displayState.cardTheme), [displayState.cardTheme]);
  useEffect(() => void sceneRef.current?.setTableTheme(tableTheme), [tableTheme]);
  useEffect(() => void sceneRef.current?.setGraphicsQuality(profile.graphicsQuality), [profile.graphicsQuality]);

  // Online table look follows the table's own theme.
  useEffect(() => {
    if (isOnline && snap) setTableTheme(snap.match.tableTheme as TableThemeId);
  }, [isOnline, snap?.match.tableTheme]); // eslint-disable-line react-hooks/exhaustive-deps

  // Camera once we know whether we are seated or watching.
  const roleRef = useRef<string | null>(null);
  useEffect(() => {
    if (!isOnline || !snap) return;
    if (roleRef.current !== snap.role) {
      roleRef.current = snap.role;
      setCameraPreset(snap.role === 'spectator' ? 'full_table' : 'player_seat');
    }
  }, [isOnline, snap]);

  // Computer opponents (practice only).
  useEffect(() => {
    if (screen !== 'playing' || paused || isOnline) return;
    if (matchState.phase !== 'playing' && matchState.phase !== 'awaiting_whot_shape') return;
    const active = matchState.phase === 'awaiting_whot_shape' ? matchState.players.find((p) => p.id === matchState.awaitingWhotPlayerId) : matchState.players[matchState.activePlayerIndex];
    if (!active || active.kind !== 'computer') return;
    const t = window.setTimeout(() => {
      setMatchState((prev) => {
        if (prev.phase !== 'playing' && prev.phase !== 'awaiting_whot_shape') return prev;
        const cur = prev.phase === 'awaiting_whot_shape' ? prev.players.find((p) => p.id === prev.awaitingWhotPlayerId) : prev.players[prev.activePlayerIndex];
        if (!cur || cur.kind !== 'computer') return prev;
        const next = applyPlayerAction(prev, computeAIMoveForMatch(prev, cur.id, cur.aiLevel ?? 8));
        if (next === prev && prev.phase === 'playing') return applyPlayerAction(prev, { type: 'draw_card', playerId: cur.id });
        return next;
      });
    }, 2100);
    return () => window.clearTimeout(t);
  }, [screen, paused, isOnline, matchState]);

  // Match completion: offline computer progress is five games per level; three wins advance one level.
  useEffect(() => {
    if (screen !== 'playing' || displayState.phase !== 'match_over' || isSpectator) return;
    const id = displayState.matchId;
    if (settledRef.current.has(id)) return;
    settledRef.current.add(id);
    const won = displayState.matchWinnerId === localPlayerId;
    setProfile((prev) => ({
      ...prev,
      avatarCustomisationTokens: prev.avatarCustomisationTokens + 1,
    }));

    const level = practiceMeta.aiLevel;
    if (!isOnline && level && level >= 1 && level <= 5) {
      if (account && account !== 'loading') {
        void whotApi.recordPracticeResult({ level, won, matchId: id }).then((result) => {
          if (!result.ok) return;
          setProfile((prev) => ({
            ...prev,
            highestUnlockedAiLevel: result.highestAiLevel,
            aiPracticeProgress: result.aiPracticeProgress,
          }));
          setServerProfile((prev) => prev ? {
            ...prev,
            highestAiLevel: result.highestAiLevel,
            aiPracticeProgress: result.aiPracticeProgress,
          } : prev);
        });
      } else {
        setProfile((prev) => {
          if (level !== prev.highestUnlockedAiLevel || level >= 5) return prev;
          const current = prev.aiPracticeProgress.level === level
            ? prev.aiPracticeProgress
            : { version: 1 as const, level, gamesPlayed: 0, wins: 0, processedMatchIds: [] };
          if (current.processedMatchIds.includes(id)) return prev;
          const gamesPlayed = current.gamesPlayed + 1;
          const wins = current.wins + (won ? 1 : 0);
          const processedMatchIds = [...current.processedMatchIds, id].slice(-128);
          const promoted = gamesPlayed >= 5 && wins >= 3;
          const reset = gamesPlayed >= 5;
          const nextLevel = promoted ? Math.min(5, level + 1) : level;
          return {
            ...prev,
            highestUnlockedAiLevel: nextLevel,
            aiPracticeProgress: {
              version: 1,
              level: nextLevel,
              gamesPlayed: reset ? 0 : gamesPlayed,
              wins: reset ? 0 : wins,
              processedMatchIds,
            },
          };
        });
      }
    }

    // Refresh the "resume" pointer and stats after an online table finishes.
    if (isOnline) void whotApi.profile().then((r) => r.ok && setServerProfile(r as unknown as WhotProfile));
  }, [screen, displayState.phase, displayState.matchId, displayState.matchWinnerId, isSpectator, isOnline, localPlayerId, practiceMeta.aiLevel, account]);

  // ── Waiting list / room follow-up for tables that belong to a room ──
  const roomId = isOnline && snap ? snap.match.roomId : null;
  useEffect(() => {
    setWaitlist(null);
    if (!roomId || !onlineMatchId) return;
    let live = true;
    const poll = async () => {
      const r = await whotApi.room(roomId, { code: onlineCode });
      if (!live || !r.ok) return;
      setWaitlist({ available: r.room.waitlistAllowed && !r.you.seated, queued: r.you.waitlisted, position: r.you.waitlistPosition });
      // A seat was offered to this spectator for the next game: follow it automatically.
      if (r.you.seated && r.room.matchId && r.room.matchId !== onlineMatchId && r.room.status === 'live') {
        announcerRef.current?.resetMatchDeduplication();
        setOnlineMatchId(r.room.matchId);
      }
    };
    void poll();
    const t = window.setInterval(() => void poll(), 4000);
    return () => {
      live = false;
      window.clearInterval(t);
    };
  }, [roomId, onlineMatchId, onlineCode]);

  // ── Launchers ──
  const launchPractice = useCallback(
    (params: { seats: PlayerSeatConfig[]; ruleset: WhotRuleset; cardTheme: CardThemeId; newTableTheme?: TableThemeId; title: string; aiLevel?: number }) => {
      soundRef.current?.unlock();
      announcerRef.current?.resetMatchDeduplication();
      processedPracticeEvents.current = 0;
      const fresh = createWhotMatch({
        matchId: `trc_practice_${Date.now()}_${Math.floor(Math.random() * 999)}`,
        seed: Math.floor(Date.now() % 10000000),
        ruleset: params.ruleset,
        cardTheme: params.cardTheme,
        seats: params.seats,
      });
      if (params.newTableTheme) setTableTheme(params.newTableTheme);
      setOnlineMatchId(null);
      setMatchState(fresh);
      setPracticeMeta({ title: params.title, aiLevel: params.aiLevel });
      setPaused(false);
      setModal('none');
      setScreen('playing');
      setCameraPreset('player_seat');
      announcerRef.current?.enqueue({ eventId: `${fresh.matchId}_start`, eventType: 'match_begins', phrase: DEFAULT_ANNOUNCER_PHRASES.match_begins, priority: 'high' });
    },
    []
  );

  const humanSeat = useCallback(
    (): PlayerSeatConfig => ({ id: profile.userId, displayName: account && account !== 'loading' ? account.displayName : 'You', avatarId: profile.selectedAvatarId, kind: 'human' }),
    [profile.userId, profile.selectedAvatarId, account]
  );

  const launchQuickSolo = useCallback(
    (aiLevelOverride?: number, opponentCount = 3) => {
      const lvl = aiLevelOverride ?? Math.min(profile.highestUnlockedAiLevel, 5);
      launchPractice({
        seats: [humanSeat(), ...PRACTICE_OPPONENTS.slice(0, opponentCount).map((o, i) => ({ id: `ai_opp_${i + 1}`, displayName: o.name, avatarId: o.avatarId, kind: 'computer' as const, aiLevel: lvl }))],
        ruleset: TRC_WHOT_STANDARD_V1,
        cardTheme: profile.preferredCardTheme,
        title: `Practice vs Computer — Level ${lvl}`,
        aiLevel: lvl,
      });
    },
    [profile.highestUnlockedAiLevel, profile.preferredCardTheme, launchPractice, humanSeat]
  );

  const enterOnlineMatch = useCallback((matchId: string, code?: string) => {
    soundRef.current?.unlock();
    announcerRef.current?.resetMatchDeduplication();
    settledRef.current.delete(matchId);
    roleRef.current = null;
    setOnlineCode(code);
    setOnlineMatchId(matchId);
    setPaused(false);
    setModal('none');
    setScreen('playing');
    syncUrl(`/games/whot-arena/match/${encodeURIComponent(matchId)}${code ? `?code=${encodeURIComponent(code)}` : ''}`);
    announcerRef.current?.enqueue({ eventId: `${matchId}_start`, eventType: 'match_begins', phrase: DEFAULT_ANNOUNCER_PHRASES.match_begins, priority: 'high' });
  }, []);

  const exitToLobby = useCallback(() => {
    setPaused(false);
    setOnlineMatchId(null);
    setOnlineCode(undefined);
    setGiftOpen(false);
    setScreen('lobby');
    setCameraPreset('title_orbit');
    setMatchState(createShowcaseMatch(loadLocalPlayerProfile()));
    processedPracticeEvents.current = 0;
    syncUrl('/games/whot-arena');
    void whotApi.profile().then((r) => r.ok && setServerProfile(r as unknown as WhotProfile));
  }, []);

  // Deep links: /games/whot-arena/{rooms[/ref],match/:id,tournaments,leaderboard,stats,quick}
  const initialApplied = useRef(false);
  useEffect(() => {
    if (!initial || initialApplied.current || account === 'loading') return;
    initialApplied.current = true;
    const signed = account !== null;
    // The plain route keeps the title screen; never override something the player already started.
    if (initial.view === 'lobby') return;
    setScreen((s) => (s === 'playing' ? s : 'lobby'));
    if (initial.view === 'leaderboard') return void setModal('leaderboards');
    if (!signed) return;
    if (initial.view === 'match') return void enterOnlineMatch(initial.matchId, initial.code);
    if (initial.view === 'quick') return void setModal('quick_match');
    if (initial.view === 'tournaments') {
      if (initial.tournamentId) setDeepTournament(initial.tournamentId);
      return void setModal('tournament');
    }
    if (initial.view === 'stats') return void setModal('my_stats');
    if (initial.roomRef) setDeepRoom({ ref: initial.roomRef, code: initial.code });
    setModal('rooms');
  }, [initial, account, enterOnlineMatch]);

  // ?autostart=1 and keyboard shortcuts
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get('autostart') === '1') launchQuickSolo(1, 3);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (screen === 'title' && modal === 'none') {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          launchQuickSolo();
        }
        return;
      }
      if (screen === 'playing') {
        if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
          e.preventDefault();
          setPaused((p) => !p);
        } else if (e.key === 'l' || e.key === 'L') {
          handleAnnounceLastCard();
        } else if (e.key === ' ' && !paused && !isSpectator) {
          e.preventDefault();
          handleDrawCard();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [screen, modal, paused, isSpectator, launchQuickSolo, handleAnnounceLastCard, handleDrawCard]);

  // ── Settings handlers ──
  const handleUpdateAnnouncerPrefs = (partial: Partial<AnnouncerPreferences>) => setAnnouncerPrefs(announcerRef.current!.setPreferences(partial));
  const handlePreviewAnnouncer = (g: AnnouncerVoiceGender) => announcerRef.current!.previewVoice(g);
  const handleUpdateAudioSettings = (partial: Partial<AudioChannelSettings>) => {
    const updated = soundRef.current!.updateSettings(partial);
    setAudioSettings(updated);
    if (partial.adVideoMuted !== undefined) {
      houseAdsRef.current!.setVideoMuted(updated.adVideoMuted);
      sponsorAdsRef.current?.setVideoMuted(updated.adVideoMuted);
    }
  };
  const handleChangeGraphicsQuality = (q: GraphicsQualityMode) => {
    setProfile((prev) => ({ ...prev, graphicsQuality: q }));
    savePrefs({ graphics: q });
  };

  const toggleGiftsMuted = () => {
    setGiftsMuted((v) => {
      savePrefs({ muteGifts: !v });
      return !v;
    });
  };
  const toggleReduceEffects = () => {
    setReduceEffects((v) => {
      savePrefs({ reduceEffects: !v });
      return !v;
    });
  };

  const handleJoinWaitlist = async (termsAccepted: boolean): Promise<string | null> => {
    if (!roomId) return 'This table has no waiting list.';
    const r = await whotApi.roomAction(roomId, 'waitlist', { termsAccepted, code: onlineCode });
    if (!r.ok) return r.error;
    setWaitlist((w) => ({ available: true, queued: true, position: r.position ?? w?.position ?? null }));
    return null;
  };
  const handleLeaveWaitlist = async () => {
    if (!roomId) return;
    await whotApi.roomAction(roomId, 'leave-waitlist', {});
    setWaitlist((w) => (w ? { ...w, queued: false, position: null } : w));
  };

  const handleUnlockAvatarStylePack = (packId: string): string | null => {
    const res = unlockAvatarStylePack(profile.avatarCustomisationTokens, profile.unlockedAvatarStylePacks, packId);
    if (!res.ok) return res.error ?? 'Unable to unlock style pack.';
    soundRef.current?.playWhotFanfare();
    setProfile((prev) => ({ ...prev, avatarCustomisationTokens: res.remainingTokens, unlockedAvatarStylePacks: res.unlockedPackIds }));
    return null;
  };

  const selectedAvatar = getAvatarById(profile.selectedAvatarId);
  const selectedThemeSpec = getCardTheme(profile.preferredCardTheme);
  const signedIn = account !== null && account !== 'loading';
  const onlineEnabled = config?.enabled !== false;
  const needSignIn = (
    <Link href="/auth?mode=login&next=/games/whot-arena" className="font-bold text-[#F5C542] underline">
      Sign in to TRC
    </Link>
  );

  const openOnline = (m: ActiveModal) => {
    if (!signedIn || !onlineEnabled) return;
    setModal(m);
  };

  const giftRecipients = useMemo(
    () =>
      isOnline && snap
        ? snap.match.players.filter((p) => p.userId !== snap.youUserId && !p.forfeited).map((p) => ({ userId: p.userId, name: p.displayName }))
        : [],
    [isOnline, snap]
  );

  const onlineLoading = isOnline && !snap && !online.fatal;

  return (
    <div className="relative h-[100dvh] w-screen overflow-hidden bg-[#070709] text-[#F6F7F9] select-none">
      {shouldRender3D ? <div ref={canvasMountRef} className="fixed inset-0 z-0 h-full w-full" /> : null}
      {screen === 'playing' && whotViewMode === '2d' && !onlineLoading && !online.fatal ? (
        <div className="fixed inset-0 z-0 flex items-center justify-center overflow-y-auto bg-[#07140f] pb-28 pt-20">
          <WhotTable2D projection={spectatorProjection} localPlayerId={localPlayerId} spectator={isSpectator} />
        </div>
      ) : null}

      {/* TITLE */}
      {screen === 'title' && modal === 'none' && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between overflow-y-auto bg-gradient-to-r from-[#070709]/88 via-[#070709]/35 to-transparent p-5 sm:p-10">
          <div className="pointer-events-auto my-auto max-w-lg">
            <div className="mb-4 flex items-center gap-3.5">
              <svg viewBox="0 0 64 64" className="h-14 w-14 shrink-0" aria-hidden="true">
                <defs>
                  <linearGradient id="trcGold" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#FFE082" />
                    <stop offset="55%" stopColor="#F5C542" />
                    <stop offset="100%" stopColor="#B88214" />
                  </linearGradient>
                </defs>
                <polygon points="32,3 57,17 57,47 32,61 7,47 7,17" fill="#0D0F16" stroke="url(#trcGold)" strokeWidth="2.5" />
                <polygon points="32,12 37,24 50,24 39.5,31.5 43.5,44 32,36.5 20.5,44 24.5,31.5 14,24 27,24" fill="url(#trcGold)" />
                <circle cx="32" cy="30" r="5" fill="#5B1325" />
              </svg>
              <div>
                <div className="font-mono text-xs font-semibold uppercase tracking-[0.28em] text-[#F5C542]">THE REMNANT CLAN</div>
                <h1 className="font-[family-name:var(--font-trc-display)] text-4xl font-extrabold tracking-tight text-white sm:text-5xl">TRC WHOT ARENA</h1>
              </div>
            </div>
            <p className="max-w-md text-sm leading-relaxed text-[#E7E9EE]/90 sm:text-base">
              Authentic 54-card Nigerian Whot in a 3D Lagos gaming lounge. Practise one-on-one against five computer difficulty levels, or play real people in rooms, competitions and tournaments.
            </p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <button
                type="button"
                data-start="true"
                onClick={() => launchQuickSolo()}
                className="flex items-center gap-2.5 rounded-xl bg-[#F5C542] px-6 py-3.5 font-[family-name:var(--font-trc-display)] text-base font-extrabold text-[#070709] shadow-xl transition hover:bg-[#ffd45c]"
              >
                <Play className="h-5 w-5 fill-current" />
                Practise vs Computer
              </button>
              <button
                type="button"
                data-testid="title-lobby"
                onClick={() => setScreen('lobby')}
                className="flex items-center gap-2 rounded-xl border border-[#F5C542]/45 bg-[#0D0F16]/92 px-5 py-3.5 font-[family-name:var(--font-trc-display)] text-sm font-bold text-white transition hover:border-[#F5C542] hover:bg-[#161925]"
              >
                <LayoutGrid className="h-4 w-4 text-[#F5C542]" />
                Play Online
              </button>
            </div>
          </div>
          <div className="pointer-events-auto flex flex-wrap items-center justify-between gap-2 text-xs text-[#C8CDD8]/85">
            <Link href="/" className="rounded-lg border border-white/15 bg-[#0D0F16]/90 px-3 py-1.5 font-semibold text-[#E7E9EE] hover:border-[#F5C542]/60">
              ← Back to TRC
            </Link>
            <span className="font-mono tracking-wide">Click card or market · Space draw · L last card · Esc menu</span>
            <span className="font-mono text-[#9EA4B3]">
              Deck: {selectedThemeSpec.name} · Player appearance selected
            </span>
          </div>
        </div>
      )}

      {/* LOBBY */}
      {screen === 'lobby' && modal === 'none' && (
        <div className="fixed inset-0 z-20 flex flex-col overflow-hidden bg-[#070709]/88">
          <header className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 bg-[#0D0F16] px-4 py-3 sm:px-5">
            <div className="flex items-center gap-3">
              <button type="button" onClick={() => setScreen('title')} className="font-[family-name:var(--font-trc-display)] text-lg font-extrabold tracking-tight text-white hover:text-[#F5C542]">
                TRC WHOT ARENA
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <button type="button" onClick={() => setModal('avatar_studio')} className="flex items-center gap-2 rounded-lg border border-white/15 bg-[#131722] px-3 py-1.5 font-semibold text-[#E7E9EE] hover:border-[#F5C542]/50">
                <UserCircle2 className="h-4 w-4 text-[#F5C542]" />
                Change avatar
              </button>
              <button type="button" onClick={() => setModal('card_gallery')} className="flex items-center gap-2 rounded-lg border border-white/15 bg-[#131722] px-3 py-1.5 font-semibold text-[#E7E9EE] hover:border-[#F5C542]/50">
                <Palette className="h-4 w-4 text-[#2CEAA3]" />
                {selectedThemeSpec.name}
              </button>
              <button
                type="button"
                data-testid="lobby-token-pill"
                onClick={() => setModal('avatar_studio')}
                className="flex items-center gap-1.5 rounded-lg border border-[#2CEAA3]/40 bg-[#0D1E19] px-3 py-1.5 font-mono font-bold tabular-nums text-[#2CEAA3] hover:border-[#2CEAA3]"
                title="Cosmetic avatar tokens earned by finishing matches. Not money and not convertible."
              >
                <Sparkles className="h-3.5 w-3.5" />
                {profile.avatarCustomisationTokens} Style Tokens
              </button>
              <Link href="/" className="rounded-lg border border-white/15 px-3 py-1.5 font-semibold text-[#C8CDD8] hover:text-white">
                Back to TRC
              </Link>
              <button type="button" onClick={() => setScreen('title')} aria-label="Back to title" className="rounded-lg border border-white/15 p-1.5 text-[#9EA4B3] hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          <main className="min-h-0 flex-1 overflow-y-auto p-4 sm:p-6">
            <div className="mx-auto max-w-6xl space-y-4">
              {resumeId && signedIn && (
                <div className="flex flex-col gap-2 rounded-xl border border-[#FF4D2E]/50 bg-[#1B1214] px-4 py-3 sm:flex-row sm:items-center sm:justify-between" data-testid="resume-banner">
                  <span className="text-sm font-semibold text-white">You have a game in progress. Its clock is still running.</span>
                  <button type="button" onClick={() => enterOnlineMatch(resumeId)} className="rounded-lg bg-[#FF4D2E] px-4 py-2 text-sm font-extrabold text-white">
                    Resume match
                  </button>
                </div>
              )}

              <div className="rounded-xl border border-white/10 bg-[#10131C] px-4 py-2.5 text-xs text-[#C8CDD8]" data-testid="online-status">
                {account === 'loading' ? (
                  'Checking your TRC account…'
                ) : !signedIn ? (
                  <>Online play uses your TRC account. {needSignIn} to play real people. Practice vs Computer works without an account.</>
                ) : !onlineEnabled ? (
                  'Online WHOT ARENA tables are switched off right now. Practice vs Computer is available.'
                ) : config?.realValueEnabled ? (
                  <>Signed in as <strong className="text-white">{(account as { displayName: string }).displayName}</strong>. Paid tables are open: stakes use your TRC Coin wallet with a fixed 10% commission.</>
                ) : (
                  <>Signed in as <strong className="text-white">{(account as { displayName: string }).displayName}</strong>. Free tables are open. Paid TRC Coin tables are not enabled yet.</>
                )}
              </div>

              <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                <button type="button" onClick={() => setModal('solo_ai')} className="flex flex-col justify-between rounded-xl border border-[#F5C542]/35 bg-[#121622] p-5 text-left transition hover:border-[#F5C542]">
                  <div>
                    <Bot className="mb-3 h-7 w-7 text-[#F5C542]" />
                    <h2 className="font-[family-name:var(--font-trc-display)] text-lg font-bold text-white">Practice vs Computer</h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#9EA4B3]">Five difficulty levels. Win 3 of 5 games to advance. Free computer practice, no coin entry or prizes. Unlocked to Level {profile.highestUnlockedAiLevel}.</p>
                  </div>
                  <div className="mt-4 text-xs font-bold text-[#F5C542]">Set up a table →</div>
                </button>

                <button
                  type="button"
                  data-testid="lobby-quick-match"
                  disabled={!signedIn || !onlineEnabled}
                  onClick={() => openOnline('quick_match')}
                  className="flex flex-col justify-between rounded-xl border border-[#2CEAA3]/40 bg-[#0F1B1A] p-5 text-left transition hover:border-[#2CEAA3] disabled:cursor-not-allowed disabled:opacity-55"
                >
                  <div>
                    <Coins className="mb-3 h-7 w-7 text-[#2CEAA3]" />
                    <h2 className="font-[family-name:var(--font-trc-display)] text-lg font-bold text-white">Quick Match</h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#C8CDD8]">Real players at exactly your stake. Free tables always; paid TRC Coin tiers when enabled. No computer players online.</p>
                  </div>
                  <div className="mt-4 text-xs font-bold text-[#2CEAA3]">{signedIn ? 'Find opponents →' : 'Sign in required'}</div>
                </button>

                <button type="button" disabled={!signedIn || !onlineEnabled} onClick={() => openOnline('tournament')} className="flex flex-col justify-between rounded-xl border border-[#FF4D2E]/40 bg-[#1B1214] p-5 text-left transition hover:border-[#FF4D2E] disabled:cursor-not-allowed disabled:opacity-55">
                  <div>
                    <Trophy className="mb-3 h-7 w-7 text-[#FF4D2E]" />
                    <h2 className="font-[family-name:var(--font-trc-display)] text-lg font-bold text-white">Tournament Arena</h2>
                    <p className="mt-1 text-xs leading-relaxed text-[#C8CDD8]">Scheduled knockouts. Register, watch the bracket and play your table. Results are server-verified.</p>
                  </div>
                  <div className="mt-4 text-xs font-bold text-[#FF4D2E]">{signedIn ? 'View tournaments →' : 'Sign in required'}</div>
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  { icon: Users, tint: 'text-[#F5C542]', title: 'Friendly Room', text: 'Host a free table and share the code.', online: true, onClick: () => openOnline('create_room') },
                  { icon: PlusCircle, tint: 'text-[#2CEAA3]', title: 'Create a Competition', text: 'Bookable room with buy-in, schedule and transparent prize split.', online: true, onClick: () => openOnline('create_room') },
                  { icon: Compass, tint: 'text-[#F5C542]', title: 'Find a Room', text: 'Filter public tables by stake, seats, rules and time.', online: true, onClick: () => openOnline('rooms') },
                  { icon: Megaphone, tint: 'text-[#2CEAA3]', title: 'Requests & Challenges', text: 'Accept 1 vs 1 challenges, join public seats, or recruit for tournaments.', online: true, onClick: () => openOnline('requests') },
                  { icon: Calendar, tint: 'text-[#FF4D2E]', title: 'Scheduled Competitions', text: 'Upcoming booked events with locked terms.', online: true, onClick: () => openOnline('competitions') },
                  { icon: Eye, tint: 'text-[#2CEAA3]', title: 'Watch Live', text: 'Spectate tables, react, and join the next game from the waiting list.', online: true, onClick: () => openOnline('watch_live') },
                  { icon: Trophy, tint: 'text-[#F5C542]', title: 'Leaderboards', text: 'Daily to all-time boards from verified results.', online: false, onClick: () => setModal('leaderboards') },
                  { icon: BarChart3, tint: 'text-[#2CEAA3]', title: 'My WHOT Stats', text: 'Your verified record, streaks and paid history.', online: true, onClick: () => openOnline('my_stats') },
                  { icon: SlidersHorizontal, tint: 'text-[#FF4D2E]', title: 'Rule Studio', text: `Custom rules for practice (${profile.savedRulesets.length} saved), with JSON import/export.`, online: false, onClick: () => setModal('rule_studio') },
                ].map((c) => (
                  <button
                    key={c.title}
                    type="button"
                    disabled={c.online && (!signedIn || !onlineEnabled)}
                    onClick={c.onClick}
                    className="flex flex-col gap-1.5 rounded-xl border border-white/10 bg-[#121622] p-4 text-left transition hover:border-[#F5C542]/50 disabled:cursor-not-allowed disabled:opacity-55"
                  >
                    <c.icon className={`h-5 w-5 ${c.tint}`} />
                    <div className="font-[family-name:var(--font-trc-display)] text-sm font-bold text-white">{c.title}</div>
                    <div className="text-xs text-[#9EA4B3]">{c.text}</div>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <button type="button" onClick={() => setModal('avatar_studio')} className="flex items-center justify-between rounded-xl border border-white/10 bg-[#10131C] px-5 py-4 text-left transition hover:border-[#F5C542]/50">
                  <div>
                    <div className="font-[family-name:var(--font-trc-display)] text-sm font-bold text-white">3D Avatar Showcase ({NIGERIAN_AVATAR_REGISTRY.length} characters)</div>
                    <div className="mt-0.5 text-xs text-[#9EA4B3]">Modern, Yoruba, Hausa and Igbo styles with a 360° preview.</div>
                  </div>
                  <UserCircle2 className="h-6 w-6 shrink-0 text-[#F5C542]" />
                </button>
                <button type="button" onClick={() => setModal('card_gallery')} className="flex items-center justify-between rounded-xl border border-white/10 bg-[#10131C] px-5 py-4 text-left transition hover:border-[#2CEAA3]/50">
                  <div>
                    <div className="font-[family-name:var(--font-trc-display)] text-sm font-bold text-white">3D Card Style Gallery (4 themes)</div>
                    <div className="mt-0.5 text-xs text-[#9EA4B3]">Classic Nigerian Whot, TRC Royal, Lagos Festival and Heritage Textile.</div>
                  </div>
                  <Palette className="h-6 w-6 shrink-0 text-[#2CEAA3]" />
                </button>
              </div>
            </div>
          </main>
        </div>
      )}

      {/* IN-MATCH */}
      {screen === 'playing' && !onlineLoading && !online.fatal && (
        <MatchHUD
          matchState={isSpectator ? null : displayState}
          spectatorProjection={spectatorProjection}
          localPlayerId={localPlayerId}
          legalMoves={legalMoves}
          matchMeta={matchMeta}
          paused={paused}
          cameraPreset={cameraPreset}
          latestAnnouncement={latestAnnouncement}
          announcerPrefs={announcerPrefs}
          audioSettings={audioSettings}
          graphicsQuality={profile.graphicsQuality}
          playerMessages={online.messages.filter((m) => m.channel === 'player')}
          spectatorMessages={online.messages.filter((m) => m.channel === 'spectator')}
          waitlist={waitlist}
          giftsMuted={giftsMuted}
          reduceEffects={reduceEffects}
          notice={isOnline ? online.notice : null}
          connection={isOnline ? online.connection : 'live'}
          turnDeadlineAt={turnDeadlineAt}
          presentationMode={whotViewMode}
          onPresentationModeChange={setWhotViewMode}
          onPlayCard={handlePlayCard}
          onDrawCard={handleDrawCard}
          onDeclareWhotShape={handleDeclareWhotShape}
          onAnnounceLastCard={handleAnnounceLastCard}
          onStartNextRound={handleStartNextRound}
          onPlayAgain={() => {
            if (isOnline) {
              exitToLobby();
              if (signedIn) setModal('quick_match');
              return;
            }
            launchQuickSolo(practiceMeta.aiLevel, Math.max(1, matchState.players.length - 1));
          }}
          onPlayNextAiLevel={!isOnline && practiceMeta.aiLevel && profile.highestUnlockedAiLevel > practiceMeta.aiLevel ? () => launchQuickSolo(profile.highestUnlockedAiLevel, Math.max(1, matchState.players.length - 1)) : undefined}
          onTogglePause={() => setPaused((p) => !p)}
          onExitToLobby={exitToLobby}
          onSelectCameraPreset={setCameraPreset}
          onUpdateAnnouncerPrefs={handleUpdateAnnouncerPrefs}
          onPreviewAnnouncer={handlePreviewAnnouncer}
          onUpdateAudioSettings={handleUpdateAudioSettings}
          onChangeGraphicsQuality={handleChangeGraphicsQuality}
          onSendChatMessage={(_channel, text) => void online.sendChat(text)}
          onSendReaction={isOnline ? (kind, id) => void online.sendReaction(kind, id) : undefined}
          onOpenGiftPicker={isOnline && giftRecipients.length > 0 ? () => setGiftOpen(true) : undefined}
          onToggleGiftsMuted={toggleGiftsMuted}
          onToggleReduceEffects={toggleReduceEffects}
          onResign={isOnline && !isSpectator ? () => void online.resign().then(() => setPaused(false)) : undefined}
          onReportMatch={isOnline ? online.report : undefined}
          onJoinWaitlist={isOnline ? handleJoinWaitlist : undefined}
          onLeaveWaitlist={isOnline ? handleLeaveWaitlist : undefined}
        />
      )}

      {screen === 'playing' && onlineLoading && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/70" role="status" data-testid="table-connecting">
          <div className="rounded-xl border border-white/15 bg-[#0D0F16] px-6 py-4 text-sm text-[#E7E9EE]">Connecting to the table…</div>
        </div>
      )}
      {screen === 'playing' && online.fatal && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-black/80 p-4" role="alertdialog">
          <div className="w-full max-w-sm rounded-xl border border-[#FF4D2E]/50 bg-[#0D0F16] p-6 text-center">
            <p className="text-sm text-[#FFB4A6]">{online.fatal}</p>
            <button type="button" onClick={exitToLobby} className="mt-4 rounded-lg bg-[#F5C542] px-4 py-2 text-sm font-bold text-[#070709]">
              Back to lobby
            </button>
          </div>
        </div>
      )}

      {/* Online-only overlays: TRC gift engine (cosmetic) and reactions */}
      {isOnline && snap && (
        <>
          <GiftStageOverlayHost
            matchId={snap.match.id}
            giftContextType="whot_arena"
            muted={giftsMuted}
            reducedMotion={reduceEffects}
            lowData={profile.graphicsQuality === 'low'}
            onGift={(g) => g.recipientUserId && sceneRef.current?.setAvatarReaction(g.recipientUserId, 'celebrating')}
          />
          {giftOpen && giftRecipients.length > 0 && (
            <GiftPickerModal
              open
              onClose={() => setGiftOpen(false)}
              recipientUserId={giftRecipients[0].userId}
              recipientName={giftRecipients[0].name}
              recipients={giftRecipients}
              contextType="whot_arena"
              contextId={snap.match.id}
              onSuccess={() => setGiftOpen(false)}
            />
          )}
        </>
      )}
      {reactionToast && (
        <div role="status" className="pointer-events-none fixed right-4 top-16 z-30 rounded-xl border border-[#F5C542]/45 bg-[#17140D] px-4 py-2 text-sm font-bold text-[#F5C542] shadow-xl">
          {reactionToast}
        </div>
      )}

      {/* MODALS & STUDIOS */}
      {(modal === 'solo_ai' || modal === 'friendly') && (
        <SoloSetupModal
          initialMode={modal}
          highestUnlockedAiLevel={profile.highestUnlockedAiLevel}
          aiPracticeProgress={profile.aiPracticeProgress}
          availableRulesets={allRulesets}
          defaultCardTheme={profile.preferredCardTheme}
          defaultTableTheme={tableTheme}
          onStartMatch={(cfg: SoloLaunchConfig) =>
            launchPractice({
              seats: [humanSeat(), ...PRACTICE_OPPONENTS.slice(0, cfg.opponentCount).map((o, i) => ({ id: `ai_opp_${i + 1}`, displayName: o.name, avatarId: o.avatarId, kind: 'computer' as const, aiLevel: cfg.aiLevel }))],
              ruleset: cfg.ruleset,
              cardTheme: cfg.cardTheme,
              newTableTheme: cfg.tableTheme,
              title: `Practice vs Computer — Level ${cfg.aiLevel}`,
              aiLevel: cfg.mode === 'solo_ai' ? cfg.aiLevel : undefined,
            })
          }
          onClose={() => setModal('none')}
        />
      )}

      {modal === 'quick_match' && <QuickMatchPanel onEnterMatch={(id) => enterOnlineMatch(id)} onClose={() => setModal('none')} />}
      {(modal === 'rooms' || modal === 'create_room' || modal === 'create_challenge' || modal === 'competitions' || modal === 'watch_live') && (
        <RoomsPanel
          initialTab={modal === 'create_room' || modal === 'create_challenge' ? 'create' : 'browse'}
          initialRoomRef={deepRoom ?? undefined}
          initialKind={modal === 'competitions' ? 'competition' : undefined}
          initialMaxPlayers={modal === 'create_challenge' ? 2 : undefined}
          initialTitle={modal === 'create_challenge' ? 'TRC 1 vs 1 Challenge' : undefined}
          initialStatus={modal === 'watch_live' ? 'live' : undefined}
          savedRulesets={profile.savedRulesets}
          onEnterMatch={(id) => enterOnlineMatch(id)}
          onWatchMatch={(id, code) => enterOnlineMatch(id, code)}
          onClose={() => setModal('none')}
        />
      )}
      {modal === 'requests' && (
        <RequestsPanel
          onOpenRoom={(room) => {
            setDeepRoom({ ref: room.id, code: room.code ?? undefined });
            setModal('rooms');
          }}
          onOpenTournament={(tournament) => {
            setDeepTournament(tournament.id);
            setModal('tournament');
          }}
          onPostRoom={() => {
            setDeepRoom(null);
            setModal('create_challenge');
          }}
          onCreateTournament={() => {
            setDeepTournament(null);
            setModal('tournament');
          }}
          onClose={() => setModal('none')}
        />
      )}
      {modal === 'tournament' && <TournamentsPanel initialId={deepTournament ?? undefined} onEnterMatch={(id) => enterOnlineMatch(id)} onWatchMatch={(id) => enterOnlineMatch(id)} onClose={() => setModal('none')} />}
      {(modal === 'leaderboards' || modal === 'my_stats') && <LeaderboardPanel initialTab={modal} onClose={() => setModal('none')} />}

      {modal === 'rule_studio' && (
        <WhotRuleStudio
          savedRulesets={profile.savedRulesets}
          activeRuleset={TRC_WHOT_STANDARD_V1}
          onSaveRulesets={(savedRulesets) => setProfile((prev) => ({ ...prev, savedRulesets }))}
          onSelectRulesetForPlay={(ruleset, launchNow) => {
            if (!launchNow) return setModal('none');
            launchPractice({
              seats: [humanSeat(), ...PRACTICE_OPPONENTS.slice(0, Math.max(1, ruleset.minPlayers - 1)).map((o, i) => ({ id: `ai_custom_${i + 1}`, displayName: o.name, avatarId: o.avatarId, kind: 'computer' as const, aiLevel: Math.min(profile.highestUnlockedAiLevel, 5) }))],
              ruleset,
              cardTheme: profile.preferredCardTheme,
              title: `Custom Rules: ${ruleset.name}`,
            });
          }}
          onClose={() => setModal('none')}
        />
      )}

      {modal === 'avatar_studio' && (
        <AvatarPreview3D
          selectedAvatarId={profile.selectedAvatarId}
          customisations={profile.avatarCustomisations}
          customisationTokens={profile.avatarCustomisationTokens}
          unlockedStylePacks={profile.unlockedAvatarStylePacks}
          onUnlockStylePack={handleUnlockAvatarStylePack}
          onSelectAvatar={(avatarId: string, custom: AvatarCustomisationState) => {
            setProfile((prev) => ({ ...prev, selectedAvatarId: avatarId, avatarCustomisations: { ...prev.avatarCustomisations, [avatarId]: custom } }));
            savePrefs({ avatarId });
            setModal('none');
          }}
          onClose={() => setModal('none')}
        />
      )}

      {modal === 'card_gallery' && (
        <CardThemeGallery3D
          selectedTheme={profile.preferredCardTheme}
          onSaveTheme={(themeId: CardThemeId) => {
            setProfile((prev) => ({ ...prev, preferredCardTheme: themeId }));
            setMatchState((prev) => ({ ...prev, cardTheme: themeId }));
            savePrefs({ cardTheme: themeId });
            setModal('none');
          }}
          onClose={() => setModal('none')}
        />
      )}
    </div>
  );
}
