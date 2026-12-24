import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AlertTriangle, Home, Pause, Play, RotateCcw, Sliders, Volume2, VolumeX, X } from 'lucide-react';
import type {
  AchievementDefinition,
  AchievementProgress,
  AudioMixSettings,
  AvatarId,
  CompetitiveMode,
  DailyBonusBreakdown,
  DailyProgress,
  GameConfig,
  HostId,
  LocalStats,
  PowerUpId,
  SpecificCategoryId,
  StudioNameplateId,
  StudioOutfitId,
  TrcQuizArenaProps,
  TrcUserIdentity,
} from './types';
import { CATEGORY_LABEL_MAP } from './data/categories';
import { useLiveGamePresence } from '@/components/games/LiveGamePresence';
import { QUESTION_BANK, validateQuestionBank } from './data/questions';
import {
  loadBankManifest,
  loadQuestionsForCategory,
  type BankManifest,
} from './data/questionBankLoader';
import { arenaReducer, createInitialArenaState } from './engine/gameState';
import { getHostDialogue } from './engine/hostDialogue';
import { formatScoreValue } from './engine/scoring';
import {
  calculateDailyBonusRewards,
  formatUtcDateKey,
  getDailyChallengeForDate,
} from './engine/dailyChallenge';
import { buildDailyLeaderboard } from './engine/leaderboard';
import { evaluateSessionAchievements } from './engine/achievements';
import {
  clearLocalStats,
  loadAchievementProgress,
  loadDailyProgress,
  loadLocalStats,
  loadSavedPreferences,
  recordDailyCompletion,
  recordSessionToLocalStats,
  saveAchievementProgress,
  savePreferences,
} from './engine/storage';
import {
  defaultQuestionHistoryService,
} from './engine/questionHistoryService';
import {
  loadActiveTrcIdentity,
  switchDemoTrcAccount,
} from './identity/trcIdentity';
import { parseTournamentLocation } from './tournaments/roomLinks';
import { DEFAULT_AUDIO_MIX, QuizSoundEngine } from './audio/soundEngine';
import {
  appendAudienceMessages,
  createInitialAudienceFeed,
  generateAudienceReactions,
  type AudienceChatMessage,
} from './engine/audienceChat';
import { getStudioHost } from './engine/cosmetics';
import { StageCanvas } from './components/StageCanvas';
import { TrcBrandLockup } from './components/TrcBrandLockup';
import { QuizArenaLobby } from './components/QuizArenaLobby';
import { QuizModeConfigScreen } from './components/QuizModeConfigScreen';
import { QuizCategorySelectScreen } from './components/QuizCategorySelectScreen';
import { ProfileStudioPanel } from './components/ProfileStudioPanel';
import { CountriesExplorerModal } from './components/CountriesExplorerModal';
import { AudioSettingsModal } from './components/AudioSettingsModal';
import { StudioAudienceTicker } from './components/StudioAudienceTicker';
import { QuizReadyScreen } from './components/QuizReadyScreen';
import { QuizCountdown } from './components/QuizCountdown';
import { QuizArenaHost } from './components/QuizArenaHost';
import { ContestantPodiums } from './components/ContestantPodiums';
import { QuizScoreboard } from './components/QuizScoreboard';
import { getCompetitiveModeDisplayName, normalizeCompetitiveMode } from './config/scoringConfig';
import { QuizProgress } from './components/QuizProgress';
import { SpeedChallengeStage } from './components/SpeedChallengeStage';
import { RiskRewardStage } from './components/RiskRewardStage';
import { QuizInterstitial } from './components/QuizInterstitial';
import { QuizResults } from './components/QuizResults';
import {
  buildUnlockContext,
  defaultCosmeticProfileService,
} from './engine/cosmeticProfileService';
import {
  createEladaMatchState,
  getMinimumRecommendedPoolSize,
} from './modes/elada-ladder/EladaLadderEngine';
import type {
  EladaContestantInput,
  EladaMatchState,
} from './modes/elada-ladder/EladaLadderTypes';
import {
  EladaLadderSetupScreen,
  type EladaLaunchConfig,
} from './components/elada-ladder/EladaLadderSetupScreen';
import { EladaLadderMatchView } from './components/elada-ladder/EladaLadderMatchView';
import { TournamentWorkspace } from './tournaments/components/TournamentWorkspace';
import './styles/trc-quiz-arena.css';

export interface TrcQuizArenaHostProps extends TrcQuizArenaProps {
  initialView?: 'lobby' | 'tournaments' | 'profile';
  initialRoomSlug?: string | null;
  initialSpectateToken?: string;
  lockedCategory?: import('./types').SpecificCategoryId;
  tournamentService?: import('./tournaments/TournamentService').TournamentService;
  soloClient?: import('./services/httpAdapters').SoloServerClient;
  initialCosmeticProfile?: {
    avatarId: import('./types').AvatarId;
    outfitId: import('./types').StudioOutfitId;
    nameplateId: import('./types').StudioNameplateId;
    preferredHostId: import('./types').HostId;
  };
  onSaveCosmeticProfile?: (patch: {
    avatarId?: import('./types').AvatarId;
    preferredHostId?: import('./types').HostId;
    outfitId?: import('./types').StudioOutfitId;
    nameplateId?: import('./types').StudioNameplateId;
  }) => Promise<{ ok: boolean; error?: string }>;
}

export const TrcQuizArena: React.FC<TrcQuizArenaHostProps> = ({
  assetBasePath: _assetBasePath = '/games/trc-quiz-arena',
  currentUser = null,
  questionHistoryService,
  cosmeticProfileService,
  onExit,
  onSessionComplete,
  initialSeed,
  forceFallbackStage = false,
  initialCompetitiveMode,
  className = '',
  initialView = 'lobby',
  initialRoomSlug: hostInitialRoomSlug = null,
  initialSpectateToken: hostInitialSpectateToken,
  lockedCategory,
  tournamentService,
  soloClient,
  initialCosmeticProfile,
  onSaveCosmeticProfile,
}) => {
  const savedPrefs = useMemo(() => loadSavedPreferences(), []);
  const fallbackCategoryCounts = useMemo(
    () => validateQuestionBank(QUESTION_BANK).countsByCategory,
    []
  );
  const initialStats = useMemo(() => loadLocalStats(), []);
  const activeHistoryService = questionHistoryService ?? defaultQuestionHistoryService;
  const activeCosmeticService = cosmeticProfileService ?? defaultCosmeticProfileService;

  const [standaloneUser, setStandaloneUser] = useState<TrcUserIdentity>(() =>
    loadActiveTrcIdentity(null)
  );
  const activeUser = currentUser ?? standaloneUser;
  const isHostManagedAccount = Boolean(currentUser);

  const [bankManifest, setBankManifest] = useState<BankManifest | null>(null);
  const [showCountriesExplorer, setShowCountriesExplorer] = useState(false);
  const [inventoryNotice, setInventoryNotice] = useState<string | null>(null);
  const [isHydratingRound, setIsHydratingRound] = useState(false);
  const [eladaView, setEladaView] = useState<'none' | 'setup' | 'live'>('none');
  const [eladaMatchState, setEladaMatchState] = useState<EladaMatchState | null>(null);
  const [lastEladaLaunchConfig, setLastEladaLaunchConfig] =
    useState<EladaLaunchConfig | null>(null);
  const [pendingRoomRoute, setPendingRoomRoute] = useState<{
    slug: string;
    spectateToken?: string;
  } | null>(() => {
    if (typeof window === 'undefined') return null;
    const parsed = parseTournamentLocation(
      window.location.pathname,
      window.location.search
    );
    return parsed ? { slug: parsed.slug, spectateToken: parsed.spectateToken } : null;
  });

  const [state, dispatch] = useReducer(arenaReducer, undefined, () =>
    createInitialArenaState(
      {
        competitiveMode: initialCompetitiveMode
          ? normalizeCompetitiveMode(initialCompetitiveMode)
          : savedPrefs.competitiveMode,
        contestantCount: savedPrefs.contestantCount,
        difficulty: savedPrefs.difficulty,
        category: lockedCategory ?? savedPrefs.category,
        countrySubtopic: lockedCategory ? undefined : savedPrefs.countrySubtopic,
        roundLength: savedPrefs.roundLength,
        responseDeadlineSeconds: savedPrefs.responseDeadlineSeconds,
        aiLevel: savedPrefs.aiLevel,
        playerName: activeUser.displayName,
        playerAvatarId: savedPrefs.playerAvatarId || 'player',
        selectedHostId: savedPrefs.selectedHostId || 'chidi',
        studioOutfitId: savedPrefs.studioOutfitId || 'classic-navy',
        studioNameplateId: savedPrefs.studioNameplateId || 'studio-standard',
      },
      initialSeed,
      initialStats.gamesPlayed
    )
  );
  const isActiveRound =
    !state.isPaused &&
    !["LOBBY", "MODE_CONFIG", "CATEGORY_SELECT", "PROFILE_STUDIO", "TOURNAMENTS", "READY", "RESULTS"].includes(state.phase);
  useLiveGamePresence(lockedCategory ? "practice-studio" : "trc-quiz-arena", isActiveRound);

  const [muted, setMuted] = useState<boolean>(savedPrefs.muted);
  const [voiceEnabled, setVoiceEnabled] = useState<boolean>(
    savedPrefs.voiceEnabled
  );
  const [audioMix, setAudioMix] = useState<AudioMixSettings>(savedPrefs.audioMix);
  const [showAudioSettings, setShowAudioSettings] = useState<boolean>(false);
  const [audienceChatVisible, setAudienceChatVisible] = useState<boolean>(
    savedPrefs.audienceChatVisible
  );
  const [audienceFeed, setAudienceFeed] = useState<AudienceChatMessage[]>([]);
  const [localStats, setLocalStats] = useState<LocalStats>(initialStats);
  const [dailyDateKey, setDailyDateKey] = useState<string>(() =>
    formatUtcDateKey()
  );
  const dailyChallenge = useMemo(
    () => getDailyChallengeForDate(dailyDateKey),
    [dailyDateKey]
  );
  const [dailyProgress, setDailyProgress] = useState<DailyProgress>(() =>
    loadDailyProgress()
  );
  const [achievementProgress, setAchievementProgress] =
    useState<AchievementProgress>(() => loadAchievementProgress());
  const [newlyUnlockedBadges, setNewlyUnlockedBadges] = useState<
    AchievementDefinition[]
  >([]);
  const [lobbyTab, setLobbyTab] = useState<'play' | 'leaderboard' | 'badges'>(
    'play'
  );
  const [lastDailyBonus, setLastDailyBonus] =
    useState<DailyBonusBreakdown | null>(null);
  const [lastDailyBoardRank, setLastDailyBoardRank] = useState<number | null>(
    null
  );
  const [seenQuestionCount, setSeenQuestionCount] = useState<number>(() =>
    activeHistoryService.getQuestionExposureHistory(activeUser.id).length
  );

  const soundRef = useRef<QuizSoundEngine | null>(null);
  if (!soundRef.current) {
    soundRef.current = new QuizSoundEngine(
      savedPrefs.muted,
      savedPrefs.voiceEnabled,
      savedPrefs.audioMix
    );
  }
  const onSessionCompleteRef = useRef(onSessionComplete);
  onSessionCompleteRef.current = onSessionComplete;
  const recordedSessionIdRef = useRef<number>(-1);
  const lastUrgencySecRef = useRef<number>(-1);
  const lastHandledEventNonceRef = useRef<number>(0);
  const recordedExposureKeysRef = useRef<Set<string>>(new Set());
  const lastAudienceSessionIdRef = useRef<number>(-1);
  const lastAudienceRevealKeyRef = useRef<string>('');
  const previousLeaderNameRef = useRef<string | null>(null);

  const totalBankCount = bankManifest?.totalPublishedQuestions ?? QUESTION_BANK.length;
  const categoryCounts: Record<SpecificCategoryId, number> =
    bankManifest?.categoryCounts ?? fallbackCategoryCounts;

  // Hydrate verified 20,000+ sharded bank manifest on mount
  useEffect(() => {
    let active = true;
    loadBankManifest().then((loaded) => {
      if (active && loaded) {
        setBankManifest(loaded);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const cosmeticUnlockCtx = useMemo(
    () =>
      buildUnlockContext({
        stats: localStats,
        achievements: achievementProgress,
        dailyProgress,
        isGuest: !activeUser.isAuthenticated,
      }),
    [localStats, achievementProgress, dailyProgress, activeUser.isAuthenticated]
  );

  const cosmeticProfile = useMemo(
    () => activeCosmeticService.loadProfile(activeUser, cosmeticUnlockCtx),
    [activeCosmeticService, activeUser, cosmeticUnlockCtx]
  );

  // Keep player display name strictly locked to active TRC Account identity
  // and synchronize per-account cosmetics (with strict guest entitlement isolation)
  useEffect(() => {
    const profile = activeCosmeticService.loadProfile(activeUser, cosmeticUnlockCtx);
    const patch: Partial<GameConfig> = {};
    if (state.config.playerName !== activeUser.displayName) {
      patch.playerName = activeUser.displayName;
    }
    if (state.config.playerAvatarId !== profile.avatarId) {
      patch.playerAvatarId = profile.avatarId;
    }
    if (state.config.selectedHostId !== profile.preferredHostId) {
      patch.selectedHostId = profile.preferredHostId;
    }
    if (state.config.studioOutfitId !== profile.equippedOutfitId) {
      patch.studioOutfitId = profile.equippedOutfitId;
    }
    if (state.config.studioNameplateId !== profile.equippedNameplateId) {
      patch.studioNameplateId = profile.equippedNameplateId;
    }
    if (Object.keys(patch).length > 0) {
      dispatch({ type: 'UPDATE_CONFIG', patch });
    }
    setSeenQuestionCount(
      activeHistoryService.getQuestionExposureHistory(activeUser.id).length
    );
  }, [
    activeUser,
    cosmeticUnlockCtx,
    activeCosmeticService,
    state.config.playerName,
    state.config.playerAvatarId,
    state.config.selectedHostId,
    state.config.studioOutfitId,
    state.config.studioNameplateId,
    activeHistoryService,
  ]);

  // Open canonical tournament room URL directly on mount or browser navigation
  useEffect(() => {
    if (pendingRoomRoute && state.phase !== 'TOURNAMENTS') {
      dispatch({ type: 'OPEN_TOURNAMENTS' });
    }
  }, [pendingRoomRoute, state.phase]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      const parsed = parseTournamentLocation(
        window.location.pathname,
        window.location.search
      );
      if (parsed) {
        setPendingRoomRoute({
          slug: parsed.slug,
          spectateToken: parsed.spectateToken,
        });
        dispatch({ type: 'OPEN_TOURNAMENTS' });
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  // Dispose Web Audio cleanly on unmount
  useEffect(() => {
    const engine = soundRef.current;
    return () => {
      engine?.dispose();
    };
  }, []);

  // Optional ?autostart=1&mode=SPEED_CHALLENGE|RISK_REWARD query param (accepts legacy FASTEST_FINGER alias)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const modeParam = params.get('mode');
    if (
      modeParam === 'SPEED_CHALLENGE' ||
      modeParam === 'FASTEST_FINGER' ||
      modeParam === 'RISK_REWARD'
    ) {
      dispatch({
        type: 'SELECT_COMPETITIVE_MODE',
        competitiveMode: normalizeCompetitiveMode(modeParam),
        openConfig: false,
      });
    }
    if (params.get('autostart') === '1') {
      dispatch({ type: 'START_SHOW', skipToCountdown: true });
    }
  }, []);

  // Mirror high-level state to document.body.dataset.state & scroll to top on screen switches
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (
      state.phase === 'LOBBY' ||
      state.phase === 'MODE_CONFIG' ||
      state.phase === 'CATEGORY_SELECT' ||
      state.phase === 'PROFILE_STUDIO' ||
      state.phase === 'TOURNAMENTS'
    ) {
      document.body.dataset.state = 'title';
    } else if (state.phase === 'RESULTS') {
      document.body.dataset.state = 'gameover';
    } else if (state.isPaused) {
      document.body.dataset.state = 'paused';
    } else {
      document.body.dataset.state = 'playing';
    }

    if (
      typeof window !== 'undefined' &&
      (state.phase === 'LOBBY' ||
        state.phase === 'MODE_CONFIG' ||
        state.phase === 'CATEGORY_SELECT' ||
        state.phase === 'PROFILE_STUDIO' ||
        state.phase === 'TOURNAMENTS' ||
        state.phase === 'READY' ||
        state.phase === 'RESULTS')
    ) {
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, [state.phase, state.isPaused]);

  // Keep studio ambience synced with active gameplay
  useEffect(() => {
    const engine = soundRef.current;
    if (!engine) return;
    const shouldPlayAmbience =
      !muted &&
      !state.isPaused &&
      state.phase !== 'LOBBY' &&
      state.phase !== 'MODE_CONFIG' &&
      state.phase !== 'CATEGORY_SELECT' &&
      state.phase !== 'PROFILE_STUDIO' &&
      state.phase !== 'TOURNAMENTS' &&
      state.phase !== 'RESULTS';
    engine.setAmbienceActive(shouldPlayAmbience);
  }, [muted, state.isPaused, state.phase]);

  // Record user question exposure strictly when a question is actually revealed on stage
  // (covers answered, skipped, timed out, and abandoned questions — never on pre-fetch!)
  useEffect(() => {
    if (state.phase !== 'QUESTION_ACTIVE') return;
    const revealed = state.questions[state.currentQuestionIndex];
    if (!revealed) return;
    const key = `${activeUser.id}::${state.sessionId}::${revealed.id}`;
    if (recordedExposureKeysRef.current.has(key)) return;
    recordedExposureKeysRef.current.add(key);

    activeHistoryService.recordQuestionExposure(activeUser.id, [revealed.id], {
      mode: state.mode === 'daily' ? 'daily' : 'solo',
      category: revealed.category,
      subcategory: revealed.subcategory,
      outcome: 'revealed',
      canonicalFactIdsByQuestionId: {
        [revealed.id]: revealed.canonicalFactId,
      },
    });
    setSeenQuestionCount(
      activeHistoryService.getQuestionExposureHistory(activeUser.id).length
    );
  }, [
    state.phase,
    state.sessionId,
    state.currentQuestionIndex,
    state.questions,
    state.mode,
    activeUser.id,
    activeHistoryService,
  ]);

  // Countdown sequence driver (3 -> 2 -> 1 -> LET'S PLAY! -> QUESTION_ACTIVE)
  useEffect(() => {
    if (state.phase !== 'COUNTDOWN' || state.isPaused) return;
    soundRef.current?.playCountdownTick(state.countdownStep === 0, state.countdownStep);
    const delay = state.countdownStep === 0 ? 520 : 620;
    const id = window.setTimeout(() => {
      dispatch({ type: 'TICK_COUNTDOWN' });
    }, delay);
    return () => window.clearTimeout(id);
  }, [state.phase, state.countdownStep, state.isPaused]);

  // Timestamp-backed monotonic loop for active Speed Challenge & Risk & Reward engines
  useEffect(() => {
    if (state.phase !== 'QUESTION_ACTIVE' || state.isPaused) return;
    lastUrgencySecRef.current = -1;
    let lastTs = performance.now();

    const intervalId = window.setInterval(() => {
      if (document.hidden) {
        lastTs = performance.now();
        return;
      }
      const now = performance.now();
      const delta = Math.min(200, Math.max(0, now - lastTs));
      lastTs = now;
      if (delta > 0) {
        dispatch({ type: 'TICK_MODE', deltaMs: delta });
      }
    }, 60);

    return () => window.clearInterval(intervalId);
  }, [state.phase, state.currentQuestionIndex, state.sessionId, state.isPaused]);

  // Subtle deadline urgency tick during the final 5 seconds if the player has not yet submitted
  useEffect(() => {
    if (state.phase !== 'QUESTION_ACTIVE' || state.isPaused) return;
    const activeEngine =
      state.config.competitiveMode === 'SPEED_CHALLENGE'
        ? state.speedChallenge
        : state.riskReward;
    if (!activeEngine || activeEngine.subPhase !== 'ACTIVE') return;
    if (activeEngine.submissionsById['player']) return;

    const remainingMs = Math.max(
      0,
      activeEngine.responseDeadlineMs - activeEngine.elapsedMs
    );
    const sec = Math.ceil(remainingMs / 1000);
    if (sec <= 5 && sec >= 1 && sec !== lastUrgencySecRef.current) {
      lastUrgencySecRef.current = sec;
      soundRef.current?.playUrgencyTick(sec);
    }
  }, [
    state.phase,
    state.isPaused,
    state.config.competitiveMode,
    state.speedChallenge,
    state.riskReward,
  ]);

  // Mode-specific engine SFX cues (fired strictly once per nonce — zero buzzer sounds)
  useEffect(() => {
    if (state.lastEngineEventNonce === lastHandledEventNonceRef.current) return;
    lastHandledEventNonceRef.current = state.lastEngineEventNonce;
    const engine = soundRef.current;
    if (!engine || !state.lastEngineEvent) return;

    switch (state.lastEngineEvent) {
      case 'answer-locked':
        engine.playSelectLock();
        break;
      case 'rival-locked':
        engine.playRivalLock();
        break;
      case 'skipped':
      case 'revealed-skipped':
        engine.playSkipSafe();
        break;
      case 'revealed-timeout':
        engine.playTimeout();
        break;
      case 'revealed-wrong':
        engine.playNegativePenalty();
        break;
      case 'revealed-correct': {
        const humanNow = state.contestants.find((c) => c.isHuman);
        if (humanNow && humanNow.streak >= 3) {
          engine.playStreakMilestone();
        } else {
          engine.playCorrect();
          if (humanNow && humanNow.streak === 2) {
            engine.playCrowdCheer('light');
          }
        }
        break;
      }
      case 'question-opened':
        engine.playRoundReveal();
        break;
      default:
        break;
    }
  }, [state.lastEngineEvent, state.lastEngineEventNonce, state.contestants]);

  // Phase transition sound effects & optional browser voice cues
  useEffect(() => {
    const engine = soundRef.current;
    if (!engine) return;

    if (state.phase === 'READY') {
      engine.playEntrance();
    } else if (state.phase === 'QUESTION_ACTIVE') {
      engine.playQuestionTransition();
      const q = state.questions[state.currentQuestionIndex];
      if (q) {
        engine.speakHostLine(q.prompt);
      }
    } else if (state.phase === 'RESULTS' && state.finalResultSnapshot) {
      const won = state.finalResultSnapshot.finalRank === 1;
      engine.playResultsReveal(won);
      const line = getHostDialogue('champion', {
        hostId: state.config.selectedHostId,
        competitiveMode: state.finalResultSnapshot.competitiveMode,
        playerWon: won,
        playerRank: state.finalResultSnapshot.finalRank,
        winnerName: state.finalResultSnapshot.standings[0]?.name,
      });
      engine.speakHostLine(line.speech);
    }
  }, [
    state.phase,
    state.currentQuestionIndex,
    state.questions,
    state.finalResultSnapshot,
    state.config.selectedHostId,
  ]);

  // Seed live simulated studio audience chat when a new match starts
  useEffect(() => {
    const inLiveShow =
      state.phase === 'READY' ||
      state.phase === 'COUNTDOWN' ||
      state.phase === 'QUESTION_ACTIVE';
    if (!inLiveShow) return;
    if (lastAudienceSessionIdRef.current === state.sessionId) return;

    lastAudienceSessionIdRef.current = state.sessionId;
    lastAudienceRevealKeyRef.current = '';
    previousLeaderNameRef.current = null;

    const modeLabel =
      state.mode === 'daily'
        ? 'Daily Studio Challenge'
        : getCompetitiveModeDisplayName(state.config.competitiveMode);
    setAudienceFeed(
      createInitialAudienceFeed({
        modeLabel,
        playerName: activeUser.displayName,
        contestantCount: state.contestants.length,
        seed: state.sessionSeed + state.sessionId,
      })
    );
  }, [
    state.phase,
    state.sessionId,
    state.sessionSeed,
    state.mode,
    state.config.competitiveMode,
    state.contestants.length,
    activeUser.displayName,
  ]);

  // Emit dynamic studio audience reactions whenever a round reveals scores & speed bonuses
  useEffect(() => {
    if (state.phase !== 'ANSWER_REVEAL') return;
    const revealKey = `${state.sessionId}-${state.currentQuestionIndex}`;
    if (lastAudienceRevealKeyRef.current === revealKey) return;
    lastAudienceRevealKeyRef.current = revealKey;

    const human = state.contestants.find((c) => c.isHuman);
    if (!human) return;

    const sorted = [...state.contestants].sort((a, b) => a.rank - b.rank || b.score - a.score);
    const leader = sorted[0] ?? human;
    const prevLeader = previousLeaderNameRef.current;
    previousLeaderNameRef.current = leader.name;

    const sc = state.speedChallenge;
    const rr = state.riskReward;
    const humanSub =
      state.config.competitiveMode === 'SPEED_CHALLENGE'
        ? sc?.submissionsById[human.id]
        : rr?.submissionsById[human.id];
    const rankings =
      state.config.competitiveMode === 'SPEED_CHALLENGE'
        ? sc?.speedRankings ?? []
        : rr?.speedRankings ?? [];
    const fastestCorrect = rankings.find((r) => r.outcome === 'correct');

    const rawOutcome =
      humanSub?.outcome ??
      (state.config.competitiveMode === 'SPEED_CHALLENGE'
        ? sc?.humanOutcome
        : rr?.humanOutcome) ??
      'timeout';
    const playerOutcome: 'correct' | 'wrong' | 'skipped' | 'timeout' =
      rawOutcome === 'correct'
        ? 'correct'
        : rawOutcome === 'incorrect'
          ? 'wrong'
          : rawOutcome === 'skipped'
            ? 'skipped'
            : 'timeout';

    const pointsDelta =
      humanSub?.pointsDelta ??
      state.lastScoreBreakdown?.totalEarned ??
      human.lastPointsDelta;

    const rivals = state.contestants.filter((c) => !c.isHuman);
    const notableRival =
      rivals.find((r) => r.lastPointsDelta >= 180) ??
      rivals.find((r) => r.lastPointsDelta <= -150) ??
      null;

    const incoming = generateAudienceReactions(
      {
        type: 'round-resolved',
        roundNumber: state.currentQuestionIndex + 1,
        modeLabel: getCompetitiveModeDisplayName(state.config.competitiveMode),
        playerName: human.name,
        playerOutcome,
        playerPointsDelta: pointsDelta,
        playerTotalScore: human.score,
        playerResponseMs:
          humanSub?.elapsedMs ?? state.lastScoreBreakdown?.elapsedMs ?? null,
        playerStreak: human.streak,
        isPerfectSpeed: Boolean(humanSub?.isPerfectSpeed || pointsDelta >= 200),
        fastestCorrectName: fastestCorrect?.displayName ?? null,
        fastestCorrectMs: fastestCorrect?.elapsedMs ?? null,
        previousLeaderName: prevLeader,
        newLeaderName: leader.name,
        newLeaderScore: leader.score,
        notableRivalEvent: notableRival
          ? {
              name: notableRival.name,
              pointsDelta: notableRival.lastPointsDelta,
              totalScore: notableRival.score,
              isPerfectSpeed: notableRival.lastPointsDelta >= 200,
            }
          : null,
      },
      state.sessionSeed + state.currentQuestionIndex * 13
    );
    setAudienceFeed((prev) => appendAudienceMessages(prev, incoming));
  }, [
    state.phase,
    state.sessionId,
    state.sessionSeed,
    state.currentQuestionIndex,
    state.contestants,
    state.config.competitiveMode,
    state.speedChallenge,
    state.riskReward,
    state.lastScoreBreakdown,
  ]);

  // Record final session stats once per completed session
  useEffect(() => {
    if (
      state.phase === 'RESULTS' &&
      state.finalResultSnapshot &&
      recordedSessionIdRef.current !== state.sessionId
    ) {
      recordedSessionIdRef.current = state.sessionId;
      const snap = state.finalResultSnapshot;
      const updated = recordSessionToLocalStats({
        score: snap.playerScore,
        bestStreak: snap.bestStreak,
        correctCount: snap.correctCount,
        totalQuestions: snap.totalQuestions,
      });
      setLocalStats(updated);
      dispatch({ type: 'SET_GAMES_PLAYED', count: updated.gamesPlayed });

      let resolvedDailyStreak = 0;
      let resolvedDailyRank: number | null = null;

      if (snap.mode === 'daily' && snap.dailyDateKey) {
        const previousProgress = loadDailyProgress();
        const bonus = calculateDailyBonusRewards({
          accuracyPercent: snap.accuracyPercent,
          finalRank: snap.finalRank,
          previousProgress,
          dateKey: snap.dailyDateKey,
        });
        const updatedDaily = recordDailyCompletion({
          dateKey: snap.dailyDateKey,
          rawScore: snap.playerScore,
          accuracyPercent: snap.accuracyPercent,
          finalRank: snap.finalRank,
          bonus,
        });
        resolvedDailyStreak = updatedDaily.currentStreak;
        setDailyProgress(updatedDaily);
        setLastDailyBonus(bonus);

        const board = buildDailyLeaderboard({
          dateKey: snap.dailyDateKey,
          playerName: activeUser.displayName,
          dailyProgress: updatedDaily,
        });
        const playerRow = board.find((entry) => entry.isHuman);
        resolvedDailyRank = playerRow ? playerRow.rank : null;
        setLastDailyBoardRank(resolvedDailyRank);
      } else {
        resolvedDailyStreak = loadDailyProgress().currentStreak;
        setLastDailyBonus(null);
        setLastDailyBoardRank(null);
      }

      const previousBadges = loadAchievementProgress();
      const { nextProgress: nextBadges, newlyUnlocked } =
        evaluateSessionAchievements({
          previous: previousBadges,
          result: snap,
          statsAfterSession: updated,
          dailyStreakDays: resolvedDailyStreak,
          dailyLeaderboardRank: resolvedDailyRank,
        });
      const savedBadges = saveAchievementProgress(nextBadges);
      setAchievementProgress(savedBadges);
      setNewlyUnlockedBadges(newlyUnlocked);
      if (newlyUnlocked.length > 0) {
        soundRef.current?.playBadgeUnlock();
      }

      onSessionCompleteRef.current?.(snap);
    }
  }, [
    state.phase,
    state.finalResultSnapshot,
    state.sessionId,
    activeUser.displayName,
  ]);

  const handleUpdateConfig = useCallback((patch: Partial<GameConfig>) => {
    // Never allow freeform playerName overrides — identity is bound to TRC account
    const { playerName: _ignoredName, ...safePatch } = patch;
    setInventoryNotice(null);
    dispatch({ type: 'UPDATE_CONFIG', patch: safePatch });
    savePreferences({
      competitiveMode: safePatch.competitiveMode,
      contestantCount: safePatch.contestantCount,
      difficulty: safePatch.difficulty,
      category: safePatch.category,
      countrySubtopic: safePatch.countrySubtopic,
      roundLength: safePatch.roundLength,
      responseDeadlineSeconds: safePatch.responseDeadlineSeconds,
      aiLevel: safePatch.aiLevel,
      playerAvatarId: safePatch.playerAvatarId,
      selectedHostId: safePatch.selectedHostId,
      studioOutfitId: safePatch.studioOutfitId,
      studioNameplateId: safePatch.studioNameplateId,
    });
  }, []);

  const handleSelectAvatar = useCallback(
    (playerAvatarId: AvatarId) => {
      soundRef.current?.unlock();
      const updated = activeCosmeticService.saveAvatar(
        activeUser,
        playerAvatarId,
        cosmeticUnlockCtx
      );
      savePreferences({ playerAvatarId: updated.avatarId });
      dispatch({ type: 'UPDATE_CONFIG', patch: { playerAvatarId: updated.avatarId } });
    },
    [activeCosmeticService, activeUser, cosmeticUnlockCtx]
  );

  const handleSelectHost = useCallback(
    (selectedHostId: HostId) => {
      soundRef.current?.unlock();
      const updated = activeCosmeticService.savePreferredHost(
        activeUser,
        selectedHostId,
        cosmeticUnlockCtx
      );
      savePreferences({ selectedHostId: updated.preferredHostId });
      dispatch({ type: 'UPDATE_CONFIG', patch: { selectedHostId: updated.preferredHostId } });
    },
    [activeCosmeticService, activeUser, cosmeticUnlockCtx]
  );

  const handleSelectOutfit = useCallback(
    (studioOutfitId: StudioOutfitId) => {
      soundRef.current?.unlock();
      const res = activeCosmeticService.equipOutfit(
        activeUser,
        studioOutfitId,
        cosmeticUnlockCtx
      );
      if (!res.ok) {
        if (res.reason) setInventoryNotice(res.reason);
        return;
      }
      savePreferences({ studioOutfitId: res.profile.equippedOutfitId });
      dispatch({
        type: 'UPDATE_CONFIG',
        patch: { studioOutfitId: res.profile.equippedOutfitId },
      });
    },
    [activeCosmeticService, activeUser, cosmeticUnlockCtx]
  );

  const handleSelectNameplate = useCallback(
    (studioNameplateId: StudioNameplateId) => {
      soundRef.current?.unlock();
      const res = activeCosmeticService.equipNameplate(
        activeUser,
        studioNameplateId,
        cosmeticUnlockCtx
      );
      if (!res.ok) {
        if (res.reason) setInventoryNotice(res.reason);
        return;
      }
      savePreferences({ studioNameplateId: res.profile.equippedNameplateId });
      dispatch({
        type: 'UPDATE_CONFIG',
        patch: { studioNameplateId: res.profile.equippedNameplateId },
      });
    },
    [activeCosmeticService, activeUser, cosmeticUnlockCtx]
  );

  const handleSwitchDemoAccount = useCallback(
    (accountId: string | 'guest') => {
      if (isHostManagedAccount) return;
      soundRef.current?.unlock();
      const next = switchDemoTrcAccount(accountId);
      setStandaloneUser(next);
      setInventoryNotice(null);
    },
    [isHostManagedAccount]
  );

  const handleOpenProfileStudio = useCallback(() => {
    soundRef.current?.unlock();
    setInventoryNotice(null);
    dispatch({ type: 'OPEN_PROFILE_STUDIO' });
  }, []);

  const handleOpenTournaments = useCallback(() => {
    soundRef.current?.unlock();
    setInventoryNotice(null);
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      const rootPath = lockedCategory ? '/quizzes/ielts-prep-quiz' : '/quizzes/trc-quiz-arena';
      window.history.replaceState(null, '', `${rootPath}/tournaments`);
    }
    dispatch({ type: 'OPEN_TOURNAMENTS' });
  }, [lockedCategory]);

  const handleSelectCountrySubtopicAndPlay = useCallback(
    (subtopicId?: string) => {
      soundRef.current?.unlock();
      setShowCountriesExplorer(false);
      setInventoryNotice(null);
      savePreferences({
        category: 'countries',
        countrySubtopic: subtopicId,
      });
      dispatch({
        type: 'UPDATE_CONFIG',
        patch: {
          category: 'countries',
          countrySubtopic: subtopicId,
        },
      });
      dispatch({ type: 'OPEN_MODE_CONFIG' });
    },
    []
  );

  const handleSelectMode = useCallback((competitiveMode: CompetitiveMode) => {
    soundRef.current?.unlock();
    setInventoryNotice(null);
    if (competitiveMode === 'ELADA_LADDER') {
      setEladaView('setup');
      return;
    }
    setEladaView('none');
    savePreferences({ competitiveMode });
    dispatch({
      type: 'SELECT_COMPETITIVE_MODE',
      competitiveMode,
      openConfig: true,
    });
  }, []);

  const handleLaunchEladaMatch = useCallback(
    async (launchConfig: EladaLaunchConfig) => {
      if (isHydratingRound) return;
      soundRef.current?.unlock();
      setInventoryNotice(null);
      setIsHydratingRound(true);

      try {
        const pools = await Promise.all(
          launchConfig.selectedCategories.map((cat) =>
            loadQuestionsForCategory({ category: cat })
          )
        );
        const deduped = new Map<string, (typeof QUESTION_BANK)[number]>();
        pools.flat().forEach((q) => {
          if (!deduped.has(q.id)) deduped.set(q.id, q);
        });
        const combinedPool = Array.from(deduped.values());
        const neededCount = getMinimumRecommendedPoolSize(launchConfig.contestantCount);
        const seed = ((state.sessionSeed + Date.now() + 9013) >>> 0);

        const freshSelection = activeHistoryService.getFreshQuestionsForMatch(
          [activeUser.id],
          {
            questionPool: combinedPool,
            questionCount: Math.min(neededCount, combinedPool.length),
            category:
              launchConfig.selectedCategories.length === 1
                ? launchConfig.selectedCategories[0]
                : 'mixed',
            difficulty: launchConfig.difficulty,
            seed,
          }
        );

        const matchQuestionPool = freshSelection.ok
          ? freshSelection.questions
          : combinedPool;

        const simRoster: Array<{
          id: string;
          displayName: string;
          avatarId: AvatarId;
          accentHex: string;
          studioOutfitId: StudioOutfitId;
          studioNameplateId: StudioNameplateId;
        }> = [
          {
            id: 'sim-tunde',
            displayName: 'Tunde (Sim)',
            avatarId: 'tunde',
            accentHex: '#F5B731',
            studioOutfitId: 'royal-gold',
            studioNameplateId: 'gold-contender',
          },
          {
            id: 'sim-adaeze',
            displayName: 'Adaeze (Sim)',
            avatarId: 'adaeze',
            accentHex: '#38BDF8',
            studioOutfitId: 'cyber-cobalt',
            studioNameplateId: 'electric-cyan',
          },
          {
            id: 'sim-emeka',
            displayName: 'Emeka (Sim)',
            avatarId: 'emeka',
            accentHex: '#F97360',
            studioOutfitId: 'crimson-spotlight',
            studioNameplateId: 'crimson-prime',
          },
          {
            id: 'sim-kemi',
            displayName: 'Kemi (Sim)',
            avatarId: 'kemi',
            accentHex: '#10B981',
            studioOutfitId: 'emerald-gala',
            studioNameplateId: 'knowledge-seeker',
          },
          {
            id: 'sim-zuri',
            displayName: 'Zuri (Sim)',
            avatarId: 'zuri',
            accentHex: '#A855F7',
            studioOutfitId: 'royal-purple-studio',
            studioNameplateId: 'broadcast-legend',
          },
        ];

        const contestants: EladaContestantInput[] = [
          {
            id: activeUser.id,
            userId: activeUser.id,
            displayName: activeUser.displayName,
            avatarId: state.config.playerAvatarId,
            accentHex: '#38BDF8',
            studioOutfitId: state.config.studioOutfitId ?? 'classic-navy',
            studioNameplateId: state.config.studioNameplateId ?? 'studio-standard',
            isPrimaryHuman: true,
            isSimulatedParticipant: false,
          },
          ...simRoster.slice(0, launchConfig.contestantCount - 1).map((r) => ({
            ...r,
            isPrimaryHuman: false,
            isSimulatedParticipant: true,
          })),
        ];

        const initialMatch = createEladaMatchState({
          matchId: `elada-${seed}`,
          contestants,
          questionPool: matchQuestionPool,
          selectedCategories: launchConfig.selectedCategories,
          categoryDisplayLabel: launchConfig.categoryDisplayLabel,
          difficulty: launchConfig.difficulty,
          responseDeadlineSeconds: launchConfig.responseDeadlineSeconds,
          officialHostId: launchConfig.officialHostId,
          seed,
          isDevelopmentSimulation: launchConfig.isDevelopmentSimulation,
          startImmediatelyInStage1: true,
        });

        setLastEladaLaunchConfig(launchConfig);
        setEladaMatchState(initialMatch);
        setEladaView('live');
      } finally {
        setIsHydratingRound(false);
      }
    },
    [
      isHydratingRound,
      state.sessionSeed,
      state.config.playerAvatarId,
      state.config.studioOutfitId,
      state.config.studioNameplateId,
      activeHistoryService,
      activeUser.id,
      activeUser.displayName,
    ]
  );

  const handleEladaQuestionsExposed = useCallback(
    (questionIds: string[]) => {
      if (questionIds.length === 0) return;
      activeHistoryService.recordQuestionExposure(activeUser.id, questionIds, {
        mode: 'ELADA_LADDER',
        matchId: eladaMatchState?.config.matchId,
      });
      setSeenQuestionCount(
        activeHistoryService.getQuestionExposureHistory(activeUser.id).length
      );
    },
    [activeHistoryService, activeUser.id, eladaMatchState?.config.matchId]
  );

  const handleSwitchMode = useCallback(() => {
    soundRef.current?.unlock();
    const nextMode: CompetitiveMode =
      state.config.competitiveMode === 'SPEED_CHALLENGE'
        ? 'RISK_REWARD'
        : 'SPEED_CHALLENGE';
    savePreferences({ competitiveMode: nextMode });
    dispatch({
      type: 'SELECT_COMPETITIVE_MODE',
      competitiveMode: nextMode,
      openConfig: true,
    });
  }, [state.config.competitiveMode]);

  const handleStartShow = useCallback(
    async (skipIntro: boolean) => {
      if (isHydratingRound) return;
      soundRef.current?.unlock();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      setLastDailyBonus(null);
      setLastDailyBoardRank(null);
      setNewlyUnlockedBadges([]);
      setInventoryNotice(null);
      setIsHydratingRound(true);

      try {
        const subtopic =
          state.config.category === 'countries'
            ? state.config.countrySubtopic
            : undefined;
        const pool = await loadQuestionsForCategory({
          category: state.config.category,
          subtopic,
        });
        const nextSeed =
          ((state.sessionSeed + 7919 + state.sessionId * 101 + Date.now()) >>> 0);
        const selection = activeHistoryService.getFreshQuestionsForMatch(
          [activeUser.id],
          {
            questionPool: pool,
            questionCount: state.config.roundLength,
            category: state.config.category,
            difficulty: state.config.difficulty,
            subtopic,
            seed: nextSeed,
          }
        );

        if (!selection.ok) {
          setInventoryNotice(selection.message);
          return;
        }

        dispatch({
          type: 'START_SHOW',
          seed: nextSeed,
          skipToCountdown: skipIntro,
          gamesPlayed: localStats.gamesPlayed,
          preselectedQuestions: selection.questions,
        });
      } finally {
        setIsHydratingRound(false);
      }
    },
    [
      isHydratingRound,
      state.config.category,
      state.config.countrySubtopic,
      state.config.roundLength,
      state.config.difficulty,
      state.sessionSeed,
      state.sessionId,
      activeHistoryService,
      activeUser.id,
      localStats.gamesPlayed,
    ]
  );

  const handleStartDailyChallenge = useCallback(
    async (skipIntro: boolean) => {
      if (isHydratingRound) return;
      soundRef.current?.unlock();
      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }
      const currentDateKey = formatUtcDateKey();
      const challenge =
        currentDateKey === dailyDateKey
          ? dailyChallenge
          : getDailyChallengeForDate(currentDateKey);
      if (currentDateKey !== dailyDateKey) {
        setDailyDateKey(currentDateKey);
      }
      setLastDailyBonus(null);
      setLastDailyBoardRank(null);
      setNewlyUnlockedBadges([]);
      setInventoryNotice(null);
      setIsHydratingRound(true);

      try {
        if (soloClient) {
          const started = await soloClient.startSession({
            mode: 'daily',
            competitiveMode: state.config.competitiveMode,
            category: challenge.category,
            difficulty: challenge.difficulty,
            count: challenge.questionCount,
            seed: challenge.seed,
            guestSessionId: activeUser.id,
          });
          soloServerSessionIdRef.current = started.sessionId;
          soloHydratedSessionRef.current = state.sessionId + 1;
          revealedSoloQIdsRef.current.clear();
          answeredSoloQIdsRef.current.clear();
          dispatch({
            type: 'START_DAILY_CHALLENGE',
            challenge,
            skipToCountdown: skipIntro,
            preselectedQuestions: started.questions,
          });
          return;
        }
        const pool = await loadQuestionsForCategory({
          category: challenge.category,
        });
        const freshResult = activeHistoryService.getFreshQuestionsForMatch(
          [activeUser.id],
          {
            questionPool: pool,
            questionCount: challenge.questionCount,
            category: challenge.category,
            difficulty: challenge.difficulty,
            seed: challenge.seed,
          }
        );
        dispatch({
          type: 'START_DAILY_CHALLENGE',
          challenge,
          skipToCountdown: skipIntro,
          preselectedQuestions: freshResult.ok ? freshResult.questions : undefined,
        });
      } finally {
        setIsHydratingRound(false);
      }
    },
    [
      isHydratingRound,
      dailyChallenge,
      dailyDateKey,
      activeHistoryService,
      activeUser.id,
    ]
  );

  // Delegated tactile Web Audio click SFX
  const handleRootClickCapture = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    const btn = target?.closest('button');
    if (!btn || btn.disabled) return;
    const testId = btn.getAttribute('data-testid') ?? '';
    if (
      testId.startsWith('answer-option-') ||
      testId.startsWith('powerup-') ||
      testId === 'rr-skip-btn'
    ) {
      return;
    }
    soundRef.current?.unlock();
    soundRef.current?.playButtonClick();
  }, []);

  const handleUsePowerUp = useCallback((powerUp: PowerUpId) => {
    soundRef.current?.unlock();
    if (powerUp === 'fiftyFifty') {
      soundRef.current?.playFiftyFifty();
    } else if (powerUp === 'audiencePoll') {
      soundRef.current?.playAudiencePoll();
    }
    const q = state.questions[state.currentQuestionIndex];
    if (
      soloClient &&
      soloServerSessionIdRef.current &&
      q &&
      q.pendingServerReveal &&
      (powerUp === 'fiftyFifty' || powerUp === 'audiencePoll')
    ) {
      void soloClient
        .getPowerUpHint({
          sessionId: soloServerSessionIdRef.current,
          questionId: q.id,
          kind: powerUp,
        })
        .then((res) => {
          if (!res.ok) return;
          dispatch({
            type: 'APPLY_SERVER_POWERUP_HINT',
            kind: powerUp,
            questionId: q.id,
            eliminatedIndices: res.eliminatedIndices,
            pollPercentages: res.pollPercentages as [number, number, number, number] | undefined,
          } as never);
        });
      return;
    }
    dispatch({ type: 'USE_POWER_UP', powerUp });
  }, [soloClient, state.currentQuestionIndex, state.questions]);

  const handleSelectSpeedChallengeAnswer = useCallback((optionIndex: number) => {
    soundRef.current?.unlock();
    dispatch({ type: 'SUBMIT_SC_ANSWER', optionIndex, contestantId: 'player' });
  }, []);

  const handleSelectRiskRewardAnswer = useCallback((optionIndex: number) => {
    soundRef.current?.unlock();
    dispatch({
      type: 'SUBMIT_RR_DECISION',
      decision: 'answer',
      optionIndex,
      contestantId: 'player',
    });
  }, []);

  const handleSkipRiskReward = useCallback(() => {
    soundRef.current?.unlock();
    dispatch({
      type: 'SUBMIT_RR_DECISION',
      decision: 'skip',
      contestantId: 'player',
    });
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      soundRef.current?.setMuted(next);
      savePreferences({ muted: next });
      return next;
    });
  }, []);

  const handleToggleVoice = useCallback(() => {
    setVoiceEnabled((prev) => {
      const next = !prev;
      soundRef.current?.setVoiceEnabled(next);
      savePreferences({ voiceEnabled: next });
      return next;
    });
  }, []);

  const handleChangeAudioMix = useCallback((patch: Partial<AudioMixSettings>) => {
    setAudioMix((prev) => {
      const next = soundRef.current?.setAudioMix({ ...prev, ...patch }) ?? {
        ...prev,
        ...patch,
      };
      savePreferences({ audioMix: next });
      return next;
    });
  }, []);

  const handleResetAudioMix = useCallback(() => {
    const reset = soundRef.current?.setAudioMix(DEFAULT_AUDIO_MIX) ?? {
      ...DEFAULT_AUDIO_MIX,
    };
    setAudioMix(reset);
    savePreferences({ audioMix: reset });
  }, []);

  const handleToggleAudienceChat = useCallback(() => {
    setAudienceChatVisible((prev) => {
      const next = !prev;
      savePreferences({ audienceChatVisible: next });
      return next;
    });
  }, []);

  const handleClearStats = useCallback(() => {
    const cleared = clearLocalStats();
    setLocalStats(cleared);
    dispatch({ type: 'SET_GAMES_PLAYED', count: 0 });
    setDailyProgress(loadDailyProgress());
    setAchievementProgress(loadAchievementProgress());
    setNewlyUnlockedBadges([]);
    setLastDailyBonus(null);
    setLastDailyBoardRank(null);
  }, []);

  const handleContinueAfterReveal = useCallback(() => {
    soundRef.current?.unlock();
    dispatch({ type: 'GO_INTERSTITIAL' });
  }, []);

  const handleAdvanceFromInterstitial = useCallback(() => {
    soundRef.current?.unlock();
    dispatch({ type: 'ADVANCE_NEXT_QUESTION' });
  }, []);

  const handleReplay = useCallback(async () => {
    if (isHydratingRound) return;
    soundRef.current?.unlock();
    setLastDailyBonus(null);
    setLastDailyBoardRank(null);
    setNewlyUnlockedBadges([]);
    setInventoryNotice(null);
    setIsHydratingRound(true);

    try {
      const subtopic =
        state.config.category === 'countries'
          ? state.config.countrySubtopic
          : undefined;
      const pool = await loadQuestionsForCategory({
        category: state.config.category,
        subtopic,
      });
      const nextSeed =
        ((state.sessionSeed + 13007 + state.sessionId * 37 + Date.now()) >>> 0);
      const count =
        state.mode === 'daily' && state.dailyChallenge
          ? state.dailyChallenge.questionCount
          : state.config.roundLength;
      const selection = activeHistoryService.getFreshQuestionsForMatch(
        [activeUser.id],
        {
          questionPool: pool,
          questionCount: count,
          category: state.config.category,
          difficulty: state.config.difficulty,
          subtopic,
          seed: nextSeed,
        }
      );

      if (!selection.ok && state.mode !== 'daily') {
        setInventoryNotice(selection.message);
        dispatch({ type: 'OPEN_MODE_CONFIG' });
        return;
      }

      dispatch({
        type: 'REPLAY_SESSION',
        seed: nextSeed,
        gamesPlayed: localStats.gamesPlayed,
        preselectedQuestions: selection.ok ? selection.questions : undefined,
      });
    } finally {
      setIsHydratingRound(false);
    }
  }, [
    isHydratingRound,
    state.config.category,
    state.config.countrySubtopic,
    state.config.roundLength,
    state.config.difficulty,
    state.sessionSeed,
    state.sessionId,
    state.mode,
    state.dailyChallenge,
    activeHistoryService,
    activeUser.id,
    localStats.gamesPlayed,
  ]);

  const handleReturnToLobby = useCallback(() => {
    soundRef.current?.cancelSpeech();
    setDailyDateKey(formatUtcDateKey());
    setDailyProgress(loadDailyProgress());
    setAchievementProgress(loadAchievementProgress());
    setNewlyUnlockedBadges([]);
    setLastDailyBonus(null);
    setLastDailyBoardRank(null);
    setInventoryNotice(null);
    setLobbyTab('play');
    dispatch({ type: 'RETURN_TO_LOBBY' });
  }, []);

  const handleViewLeaderboardFromResults = useCallback(() => {
    soundRef.current?.cancelSpeech();
    setDailyDateKey(formatUtcDateKey());
    setDailyProgress(loadDailyProgress());
    setAchievementProgress(loadAchievementProgress());
    setNewlyUnlockedBadges([]);
    setLobbyTab('leaderboard');
    dispatch({ type: 'RETURN_TO_LOBBY' });
  }, []);

  const soloServerSessionIdRef = React.useRef<string | null>(null);
  const soloHydratedSessionRef = React.useRef<number | null>(null);
  const revealedSoloQIdsRef = React.useRef<Set<string>>(new Set());
  const answeredSoloQIdsRef = React.useRef<Set<string>>(new Set());
  const hostRouteSyncedRef = React.useRef(false);
  const cosmeticInitAppliedRef = React.useRef(false);
  const lastSavedCosmeticsRef = React.useRef<string>('');

  // Sync initial deep link view (/tournaments, /tournaments/[slug], /profile) from Next.js App Router
  useEffect(() => {
    if (hostRouteSyncedRef.current) return;
    hostRouteSyncedRef.current = true;
    if (hostInitialRoomSlug) {
      setPendingRoomRoute({
        slug: hostInitialRoomSlug,
        spectateToken: hostInitialSpectateToken,
      });
      dispatch({ type: 'OPEN_TOURNAMENTS' });
    } else if (initialView === 'tournaments') {
      dispatch({ type: 'OPEN_TOURNAMENTS' });
    } else if (initialView === 'profile') {
      dispatch({ type: 'OPEN_PROFILE_STUDIO' });
    }
  }, [hostInitialRoomSlug, hostInitialSpectateToken, initialView]);

  // Apply authenticated TRC account cosmetics once received from /api/quiz-arena/me
  useEffect(() => {
    if (!initialCosmeticProfile || cosmeticInitAppliedRef.current) return;
    cosmeticInitAppliedRef.current = true;
    const key = JSON.stringify(initialCosmeticProfile);
    lastSavedCosmeticsRef.current = key;
    dispatch({
      type: 'UPDATE_CONFIG',
      patch: {
        playerAvatarId: initialCosmeticProfile.avatarId,
        studioOutfitId: initialCosmeticProfile.outfitId,
        studioNameplateId: initialCosmeticProfile.nameplateId,
        selectedHostId: initialCosmeticProfile.preferredHostId,
      },
    });
  }, [initialCosmeticProfile]);

  // Persist user cosmetic changes back to TRC server when authenticated
  useEffect(() => {
    if (!onSaveCosmeticProfile || !activeUser.isAuthenticated) return;
    const current = {
      avatarId: state.config.playerAvatarId,
      outfitId: state.config.studioOutfitId,
      nameplateId: state.config.studioNameplateId,
      preferredHostId: state.config.selectedHostId,
    };
    const key = JSON.stringify(current);
    if (!lastSavedCosmeticsRef.current) {
      lastSavedCosmeticsRef.current = key;
      return;
    }
    if (key === lastSavedCosmeticsRef.current) return;
    lastSavedCosmeticsRef.current = key;
    void onSaveCosmeticProfile(current);
  }, [
    activeUser.isAuthenticated,
    onSaveCosmeticProfile,
    state.config.playerAvatarId,
    state.config.selectedHostId,
    state.config.studioNameplateId,
    state.config.studioOutfitId,
  ]);

  // Hydrate server-authoritative solo deck from 22,249 private question shards on launch/replay
  useEffect(() => {
    if (!soloClient) return;
    if (state.mode !== 'classic') return;
    if (state.phase !== 'READY' && state.phase !== 'COUNTDOWN') return;
    if (soloHydratedSessionRef.current === state.sessionId) return;
    soloHydratedSessionRef.current = state.sessionId;
    revealedSoloQIdsRef.current.clear();
    answeredSoloQIdsRef.current.clear();

    void soloClient
      .startSession({
        mode: 'solo',
        competitiveMode: state.config.competitiveMode,
        category: state.config.category,
        subtopic: state.config.countrySubtopic,
        difficulty: state.config.difficulty,
        count: state.config.roundLength,
        seed: state.sessionSeed,
        guestSessionId: activeUser.id,
      })
      .then((started) => {
        soloServerSessionIdRef.current = started.sessionId;
        dispatch({
          type: 'REPLACE_SOLO_QUESTIONS',
          sessionId: state.sessionId,
          questions: started.questions,
        } as never);
      })
      .catch(() => {
        // Offline/fallback safety preserved seamlessly
      });
  }, [
    activeUser.id,
    soloClient,
    state.config.category,
    state.config.competitiveMode,
    state.config.countrySubtopic,
    state.config.difficulty,
    state.config.roundLength,
    state.mode,
    state.phase,
    state.sessionId,
    state.sessionSeed,
  ]);

  // Record server reveal strictly when a solo question displays + hydrate answer key on commit/timeout
  useEffect(() => {
    if (!soloClient || !soloServerSessionIdRef.current) return;
    if (state.phase !== 'QUESTION_ACTIVE') return;
    const q = state.questions[state.currentQuestionIndex];
    if (!q) return;

    if (!revealedSoloQIdsRef.current.has(q.id)) {
      revealedSoloQIdsRef.current.add(q.id);
      void soloClient.revealQuestions({
        sessionId: soloServerSessionIdRef.current,
        questionIds: [q.id],
        guestSessionId: activeUser.id,
      });
    }

    if (!q.pendingServerReveal || answeredSoloQIdsRef.current.has(q.id)) return;
    const scSub = state.speedChallenge?.submissionsById['player'];
    const rrSub = state.riskReward?.submissionsById['player'];
    const timedOut = state.timeRemainingMs <= 0;
    if (!scSub && !rrSub && !timedOut) return;

    answeredSoloQIdsRef.current.add(q.id);
    void soloClient
      .submitAnswer({
        sessionId: soloServerSessionIdRef.current,
        questionId: q.id,
        selectedOptionIndex: scSub?.selectedOptionIndex ?? rrSub?.selectedOptionIndex ?? null,
        skipped: rrSub?.decision === 'skip',
        timedOut: !scSub && !rrSub && timedOut,
        elapsedMs:
          scSub?.elapsedMs ?? rrSub?.elapsedMs ?? state.questionDurationMs,
        guestSessionId: activeUser.id,
      })
      .then((res) => {
        dispatch({
          type: 'HYDRATE_SOLO_QUESTION_ANSWER',
          questionId: q.id,
          correctIndex: res.correctIndex,
          explanation: res.explanation,
        } as never);
      });
  }, [
    activeUser.id,
    soloClient,
    state.currentQuestionIndex,
    state.phase,
    state.questionDurationMs,
    state.questions,
    state.riskReward?.submissionsById,
    state.speedChallenge?.submissionsById,
    state.timeRemainingMs,
  ]);

  const handleClearRoomRoute = useCallback(() => {
    setPendingRoomRoute(null);
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      const path = window.location.pathname;
      if (/^\/(?:quizzes|games)\/(?:trc-quiz-arena|ielts-prep-quiz)\/tournaments\//.test(path)) {
        const rootPath = lockedCategory ? '/quizzes/ielts-prep-quiz' : '/quizzes/trc-quiz-arena';
        window.history.replaceState(null, '', rootPath);
      }
    }
  }, [lockedCategory]);

  // Unified mode-aware keyboard navigation
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT')
      ) {
        return;
      }

      const key = e.key.toLowerCase();

      if (key === 'escape' && showCountriesExplorer) {
        e.preventDefault();
        setShowCountriesExplorer(false);
        return;
      }

      if (key === 'm') {
        e.preventDefault();
        handleToggleMute();
        return;
      }

      if (state.phase === 'TOURNAMENTS' || state.phase === 'PROFILE_STUDIO') {
        return;
      }

      if (
        (key === 'escape' || key === 'p') &&
        state.phase !== 'LOBBY' &&
        state.phase !== 'MODE_CONFIG' &&
        state.phase !== 'CATEGORY_SELECT' &&
        state.phase !== 'RESULTS'
      ) {
        e.preventDefault();
        dispatch({ type: 'TOGGLE_PAUSE' });
        return;
      }

      if (state.isPaused) return;

      if (state.phase === 'READY' && (key === 'enter' || key === ' ')) {
        if (target?.tagName === 'BUTTON') return;
        e.preventDefault();
        soundRef.current?.unlock();
        dispatch({ type: 'BEGIN_COUNTDOWN' });
        return;
      }

      if (state.phase === 'QUESTION_ACTIVE') {
        if (state.config.competitiveMode === 'SPEED_CHALLENGE' && state.speedChallenge) {
          const sc = state.speedChallenge;
          if (sc.subPhase === 'ACTIVE' && !sc.submissionsById['player']) {
            if (key === 'f' && state.powerUps.fiftyFifty) {
              e.preventDefault();
              handleUsePowerUp('fiftyFifty');
              return;
            }
            if (key === 'h' && state.powerUps.audiencePoll) {
              e.preventDefault();
              handleUsePowerUp('audiencePoll');
              return;
            }
            const keyMap: Record<string, number> = {
              a: 0,
              '1': 0,
              b: 1,
              '2': 1,
              c: 2,
              '3': 2,
              d: 3,
              '4': 3,
            };
            if (key in keyMap) {
              const idx = keyMap[key];
              if (state.eliminatedOptionIndices.includes(idx)) return;
              e.preventDefault();
              handleSelectSpeedChallengeAnswer(idx);
            }
          }
          return;
        }

        if (state.config.competitiveMode === 'RISK_REWARD' && state.riskReward) {
          const rr = state.riskReward;
          if (rr.subPhase === 'ACTIVE' && !rr.submissionsById['player']) {
            if (key === 's') {
              e.preventDefault();
              handleSkipRiskReward();
              return;
            }
            if (key === 'f' && state.powerUps.fiftyFifty) {
              e.preventDefault();
              handleUsePowerUp('fiftyFifty');
              return;
            }
            if (key === 'h' && state.powerUps.audiencePoll) {
              e.preventDefault();
              handleUsePowerUp('audiencePoll');
              return;
            }
            const keyMap: Record<string, number> = {
              a: 0,
              '1': 0,
              b: 1,
              '2': 1,
              c: 2,
              '3': 2,
              d: 3,
              '4': 3,
            };
            if (key in keyMap) {
              const idx = keyMap[key];
              if (state.eliminatedOptionIndices.includes(idx)) return;
              e.preventDefault();
              handleSelectRiskRewardAnswer(idx);
            }
          }
          return;
        }
      }

      if (state.phase === 'ANSWER_REVEAL' && (key === 'enter' || key === ' ')) {
        if (target?.tagName === 'BUTTON') return;
        e.preventDefault();
        handleContinueAfterReveal();
        return;
      }

      if (state.phase === 'NEXT_QUESTION' && (key === 'enter' || key === ' ')) {
        if (target?.tagName === 'BUTTON') return;
        e.preventDefault();
        handleAdvanceFromInterstitial();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showCountriesExplorer,
    state.phase,
    state.isPaused,
    state.config.competitiveMode,
    state.speedChallenge,
    state.riskReward,
    state.powerUps,
    state.eliminatedOptionIndices,
    handleToggleMute,
    handleSelectSpeedChallengeAnswer,
    handleSelectRiskRewardAnswer,
    handleSkipRiskReward,
    handleUsePowerUp,
    handleContinueAfterReveal,
    handleAdvanceFromInterstitial,
  ]);

  const humanPlayer =
    state.contestants.find((c) => c.isHuman) ?? state.contestants[0];
  const currentQuestion = state.questions[state.currentQuestionIndex] ?? null;
  const activeEngine =
    state.config.competitiveMode === 'SPEED_CHALLENGE'
      ? state.speedChallenge
      : state.riskReward;
  const isUrgent =
    state.phase === 'QUESTION_ACTIVE' &&
    Boolean(activeEngine) &&
    activeEngine?.subPhase === 'ACTIVE' &&
    !activeEngine.submissionsById['player'] &&
    activeEngine.responseDeadlineMs - activeEngine.elapsedMs <= 5000;
  const isPlayerChampion =
    state.phase === 'RESULTS' && state.finalResultSnapshot?.finalRank === 1;
  const currentCatMeta = currentQuestion
    ? CATEGORY_LABEL_MAP[currentQuestion.category]
    : CATEGORY_LABEL_MAP[state.config.category];

  const hostContext = {
    competitiveMode: state.config.competitiveMode,
    questionNumber: state.currentQuestionIndex + 1,
    totalQuestions: state.questions.length,
    categoryLabel: currentCatMeta?.shortLabel,
    streak: humanPlayer.streak,
    pointsEarned: state.lastScoreBreakdown?.totalEarned ?? 0,
    playerRank: humanPlayer.rank,
    contestantCount: state.contestants.length,
    activeContestantName: humanPlayer.name,
  };

  const progressModeLabel =
    state.mode === 'daily' && state.dailyChallenge
      ? `Daily · ${state.dailyChallenge.title}`
      : state.config.competitiveMode === 'SPEED_CHALLENGE'
        ? 'Speed Challenge'
        : 'Risk & Reward';

  return (
    <div
      onClickCapture={handleRootClickCapture}
      className={`trc-quiz-arena ${className}`}
      data-phase={state.phase}
      data-mode={state.config.competitiveMode}
      data-testid="trc-quiz-arena-root"
    >
      {/* Isolated 3D Broadcast Studio Stage */}
      <StageCanvas
        phase={state.phase}
        lastOutcome={state.lastOutcome}
        isUrgent={isUrgent}
        isPlayerChampion={isPlayerChampion}
        forceFallbackStage={forceFallbackStage}
      />

      {/* Non-crashing Fresh Question Inventory Notice */}
      {inventoryNotice && (
        <div
          role="alert"
          data-testid="inventory-exhausted-banner"
          className="fixed top-4 left-1/2 z-50 w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 rounded-2xl border border-[#F5B731]/75 bg-[#1B160B]/95 p-4 text-left shadow-2xl"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-5 h-5 text-[#F5B731] shrink-0 mt-0.5" aria-hidden="true" />
              <div>
                <div className="trc-display text-sm font-extrabold text-[#FDE68A]">
                  Fresh Unseen Pool Exhausted for Current Selection
                </div>
                <p className="mt-1 text-xs text-slate-200 leading-relaxed">
                  {inventoryNotice}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setInventoryNotice(null)}
              aria-label="Dismiss notice"
              className="text-slate-400 hover:text-white cursor-pointer p-1"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}

      {eladaView === 'setup' ? (
        <EladaLadderSetupScreen
          activeUser={activeUser}
          selectedHostId={state.config.selectedHostId ?? 'chidi'}
          lockedCategory={lockedCategory}
          onLaunchMatch={handleLaunchEladaMatch}
          onOpenTournaments={() => {
            setEladaView('none');
            handleOpenTournaments();
          }}
          onBack={() => setEladaView('none')}
        />
      ) : eladaView === 'live' && eladaMatchState ? (
        <EladaLadderMatchView
          initialState={eladaMatchState}
          primaryHumanId={activeUser.id}
          soundMuted={muted}
          voiceEnabled={voiceEnabled}
          audioMix={audioMix}
          audienceChatVisible={audienceChatVisible}
          onToggleAudienceChat={handleToggleAudienceChat}
          onOpenAudioSettings={() => setShowAudioSettings(true)}
          onQuestionsExposed={handleEladaQuestionsExposed}
          onReplay={() => {
            if (lastEladaLaunchConfig) {
              handleLaunchEladaMatch(lastEladaLaunchConfig);
            } else {
              setEladaView('setup');
            }
          }}
          onExit={() => {
            setEladaMatchState(null);
            setEladaView('none');
          }}
        />
      ) : state.phase === 'LOBBY' ? (
        <QuizArenaLobby
          config={state.config}
          activeUser={activeUser}
          stats={localStats}
          dailyChallenge={dailyChallenge}
          dailyProgress={dailyProgress}
          achievementProgress={achievementProgress}
          muted={muted}
          voiceEnabled={voiceEnabled}
          totalBankCount={lockedCategory ? categoryCounts[lockedCategory] ?? 0 : totalBankCount}
          lockedCategory={lockedCategory}
          initialLobbyTab={lobbyTab}
          onSelectMode={handleSelectMode}
          onOpenTournaments={handleOpenTournaments}
          onOpenProfileStudio={handleOpenProfileStudio}
          onOpenCountriesExplorer={() => setShowCountriesExplorer(true)}
          onSelectAvatar={handleSelectAvatar}
          onStartDailyChallenge={handleStartDailyChallenge}
          onToggleMute={handleToggleMute}
          onToggleVoice={handleToggleVoice}
          onOpenAudioSettings={() => setShowAudioSettings(true)}
          onClearStats={handleClearStats}
          onExit={onExit}
        />
      ) : state.phase === 'PROFILE_STUDIO' ? (
        <ProfileStudioPanel
          activeUser={activeUser}
          isHostManagedAccount={isHostManagedAccount}
          selectedAvatarId={state.config.playerAvatarId}
          selectedHostId={state.config.selectedHostId ?? 'chidi'}
          selectedOutfitId={state.config.studioOutfitId ?? 'classic-navy'}
          selectedNameplateId={state.config.studioNameplateId ?? 'studio-standard'}
          adminGrantedOutfitIds={cosmeticProfile.adminGrantedOutfitIds}
          adminGrantedNameplateIds={cosmeticProfile.adminGrantedNameplateIds}
          stats={localStats}
          achievements={achievementProgress}
          dailyProgress={dailyProgress}
          seenQuestionCount={seenQuestionCount}
          onSelectAvatar={handleSelectAvatar}
          onSelectHost={handleSelectHost}
          onSelectOutfit={handleSelectOutfit}
          onSelectNameplate={handleSelectNameplate}
          onSwitchDemoAccount={
            isHostManagedAccount ? undefined : handleSwitchDemoAccount
          }
          onBack={() => dispatch({ type: 'CLOSE_PROFILE_STUDIO' })}
        />
      ) : state.phase === 'TOURNAMENTS' ? (
        <TournamentWorkspace
          activeUser={activeUser}
          playerAvatarId={state.config.playerAvatarId}
          selectedHostId={state.config.selectedHostId}
          studioOutfitId={state.config.studioOutfitId}
          studioNameplateId={state.config.studioNameplateId}
          soundEnabled={!muted}
          service={tournamentService}
          questionHistoryService={activeHistoryService}
          initialRoomSlug={pendingRoomRoute?.slug ?? null}
          initialSpectateToken={pendingRoomRoute?.spectateToken}
          lockedCategory={lockedCategory}
          onClearRoomRoute={handleClearRoomRoute}
          onExitTournaments={() => {
            handleClearRoomRoute();
            dispatch({ type: 'CLOSE_TOURNAMENTS' });
          }}
        />
      ) : state.phase === 'MODE_CONFIG' ? (
        <QuizModeConfigScreen
          config={state.config}
          stats={localStats}
          categoryCounts={categoryCounts}
          totalBankCount={totalBankCount}
          onUpdateConfig={handleUpdateConfig}
          onSwitchMode={handleSwitchMode}
          onOpenProfileStudio={handleOpenProfileStudio}
          onOpenCountriesExplorer={() => setShowCountriesExplorer(true)}
          onEnterStudio={handleStartShow}
          lockedCategory={lockedCategory}
          onBack={() => dispatch({ type: 'BACK_TO_MODE_SELECT' })}
        />
      ) : state.phase === 'CATEGORY_SELECT' ? (
        <QuizCategorySelectScreen
          config={state.config}
          stats={localStats}
          categoryCounts={categoryCounts}
          totalBankCount={totalBankCount}
          onUpdateConfig={handleUpdateConfig}
          onEnterStudio={handleStartShow}
          lockedCategory={lockedCategory}
          onBack={() => dispatch({ type: 'CLOSE_CATEGORY_SELECT' })}
        />
      ) : (
        <div className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-6xl flex-col px-3.5 pt-3 pb-20 sm:px-6 sm:pt-5 sm:pb-24">
          {/* Compact Top Studio Utility Bar */}
          <header className="mb-3 sm:mb-4 flex items-center justify-between gap-3">
            <TrcBrandLockup compact />

            <div className="flex items-center gap-2">
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  handleToggleMute();
                }}
                aria-label={muted ? 'Unmute audio' : 'Mute audio'}
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] rounded-xl border border-slate-700/70 bg-[#0D1638]/92 px-3 text-xs font-semibold text-slate-200 hover:border-sky-400 cursor-pointer whitespace-nowrap"
              >
                {muted ? (
                  <VolumeX className="w-4 h-4 text-[#F97360]" aria-hidden="true" />
                ) : (
                  <Volume2 className="w-4 h-4 text-sky-300" aria-hidden="true" />
                )}
                <span className="hidden sm:inline">{muted ? 'Muted' : 'Sound'}</span>
              </button>

              <button
                type="button"
                tabIndex={-1}
                data-testid="open-audio-settings-btn"
                onClick={(e) => {
                  e.currentTarget.blur();
                  setShowAudioSettings(true);
                }}
                aria-label="Open studio audio mixer settings"
                className="inline-flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] rounded-xl border border-slate-700/70 bg-[#0D1638]/92 px-3 text-xs font-semibold text-slate-200 hover:border-[#F5B731] cursor-pointer whitespace-nowrap"
              >
                <Sliders className="w-4 h-4 text-[#F5B731]" aria-hidden="true" />
                <span className="hidden sm:inline">Mixer</span>
              </button>

              {state.phase !== 'RESULTS' && (
                <button
                  type="button"
                  tabIndex={-1}
                  onClick={(e) => {
                    e.currentTarget.blur();
                    dispatch({ type: 'TOGGLE_PAUSE' });
                  }}
                  aria-label={state.isPaused ? 'Resume game' : 'Pause game'}
                  className="inline-flex items-center justify-center gap-1.5 min-h-[40px] min-w-[40px] rounded-xl border border-slate-700/70 bg-[#0D1638]/92 px-3 text-xs font-semibold text-slate-200 hover:border-[#F5B731] cursor-pointer whitespace-nowrap"
                >
                  <Pause className="w-4 h-4 text-[#F5B731]" aria-hidden="true" />
                  <span className="hidden sm:inline">Pause</span>
                </button>
              )}
            </div>
          </header>

          {/* Main Studio Viewport */}
          <main className="flex-1 flex flex-col justify-start sm:justify-center">
            {state.phase === 'READY' && (
              <QuizReadyScreen
                config={state.config}
                contestants={state.contestants}
                readyBeat={state.readyBeat}
                hostMood={state.hostMood}
                dailyTitle={
                  state.mode === 'daily' ? state.dailyChallenge?.title : undefined
                }
                dailyEdition={
                  state.mode === 'daily'
                    ? state.dailyChallenge?.editionNumber
                    : undefined
                }
                dailyQuestionCount={
                  state.mode === 'daily'
                    ? state.dailyChallenge?.questionCount
                    : undefined
                }
                onAdvanceBeat={() => dispatch({ type: 'ADVANCE_READY_BEAT' })}
                onBeginCountdown={() => {
                  soundRef.current?.unlock();
                  dispatch({ type: 'BEGIN_COUNTDOWN' });
                }}
              />
            )}

            {state.phase === 'COUNTDOWN' && (
              <QuizCountdown step={state.countdownStep} config={state.config} />
            )}

            {(state.phase === 'QUESTION_ACTIVE' ||
              state.phase === 'ANSWER_LOCKED' ||
              state.phase === 'ANSWER_REVEAL') &&
              currentQuestion && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5 sm:gap-4 items-start">
                  {/* Primary Playfield Column */}
                  <div className="lg:col-span-8 flex flex-col gap-2.5 sm:gap-3.5">
                    <QuizProgress
                      currentIndex={state.currentQuestionIndex}
                      totalQuestions={state.questions.length}
                      score={humanPlayer.score}
                      streak={humanPlayer.streak}
                      rank={humanPlayer.rank}
                      modeLabel={progressModeLabel}
                    />

                    {/* Mobile Compact Contestant Scoreboard Strip */}
                    <div className="lg:hidden">
                      <ContestantPodiums
                        contestants={state.contestants}
                        mode="compact"
                      />
                    </div>

                    {/* Dedicated Competitive Mode Stage */}
                    {state.config.competitiveMode === 'SPEED_CHALLENGE' &&
                      state.speedChallenge && (
                        <SpeedChallengeStage
                          question={currentQuestion}
                          questionNumber={state.currentQuestionIndex + 1}
                          totalQuestions={state.questions.length}
                          phase={state.phase}
                          scState={state.speedChallenge}
                          contestants={state.contestants}
                          powerUps={state.powerUps}
                          eliminatedIndices={state.eliminatedOptionIndices}
                          audiencePoll={state.audiencePoll}
                          isPaused={state.isPaused}
                          isLastQuestion={
                            state.currentQuestionIndex >= state.questions.length - 1
                          }
                          onSelectAnswer={handleSelectSpeedChallengeAnswer}
                          onUsePowerUp={handleUsePowerUp}
                          onContinue={handleContinueAfterReveal}
                        />
                      )}

                    {state.config.competitiveMode === 'RISK_REWARD' &&
                      state.riskReward && (
                        <RiskRewardStage
                          question={currentQuestion}
                          questionNumber={state.currentQuestionIndex + 1}
                          totalQuestions={state.questions.length}
                          phase={state.phase}
                          rrState={state.riskReward}
                          contestants={state.contestants}
                          powerUps={state.powerUps}
                          eliminatedIndices={state.eliminatedOptionIndices}
                          audiencePoll={state.audiencePoll}
                          isPaused={state.isPaused}
                          isLastQuestion={
                            state.currentQuestionIndex >= state.questions.length - 1
                          }
                          onSelectAnswer={handleSelectRiskRewardAnswer}
                          onSkipQuestion={handleSkipRiskReward}
                          onUsePowerUp={handleUsePowerUp}
                          onContinue={handleContinueAfterReveal}
                        />
                      )}

                    {/* Compact Host Reaction Strip on Mobile/Tablet */}
                    <div className="lg:hidden">
                      <QuizArenaHost
                        compact
                        hostId={state.config.selectedHostId}
                        mood={state.hostMood}
                        context={hostContext}
                      />
                    </div>

                    <div className="hidden lg:flex justify-center pt-1">
                      <span className="rounded-lg border border-white/10 bg-[#050A1F]/80 px-3 py-1 text-xs font-medium text-slate-200 backdrop-blur-sm">
                        {state.config.competitiveMode === 'SPEED_CHALLENGE'
                          ? 'Keys A–D / 1–4 Answer Immediately · F 50/50 · H Audience · M Mute · Esc Pause'
                          : 'Keys A–D / 1–4 Answer · S Skip (0 pts) · F 50/50 · H Audience · M Mute · Esc Pause'}
                      </span>
                    </div>
                  </div>

                  {/* Desktop Studio Side Column: Host & Live Scoreboard */}
                  <div className="hidden lg:flex lg:col-span-4 flex-col gap-4">
                    <QuizArenaHost
                      hostId={state.config.selectedHostId}
                      mood={state.hostMood}
                      context={hostContext}
                    />

                    <QuizScoreboard
                      contestants={state.contestants}
                      aiLevel={state.config.aiLevel}
                      competitiveMode={state.config.competitiveMode}
                    />
                  </div>
                </div>
              )}

            {state.phase === 'NEXT_QUESTION' && (
              <QuizInterstitial
                completedQuestionNumber={state.currentQuestionIndex + 1}
                totalQuestions={state.questions.length}
                player={humanPlayer}
                contestants={state.contestants}
                lastBreakdown={state.lastScoreBreakdown}
                onContinue={handleAdvanceFromInterstitial}
              />
            )}

            {state.phase === 'RESULTS' && state.finalResultSnapshot && (
              <QuizResults
                result={state.finalResultSnapshot}
                contestants={state.contestants}
                localStats={localStats}
                dailyBonus={lastDailyBonus}
                dailyLeaderboardRank={lastDailyBoardRank}
                newlyUnlockedBadges={newlyUnlockedBadges}
                onPlayAgain={handleReplay}
                onSwitchMode={handleSwitchMode}
                onReturnToLobby={handleReturnToLobby}
                onViewLeaderboard={handleViewLeaderboardFromResults}
              />
            )}
          </main>
          {(state.phase === 'QUESTION_ACTIVE' ||
            state.phase === 'ANSWER_LOCKED' ||
            state.phase === 'ANSWER_REVEAL' ||
            state.phase === 'NEXT_QUESTION' ||
            state.phase === 'RESULTS') && (
            <StudioAudienceTicker
              messages={audienceFeed}
              visible={audienceChatVisible}
              onToggleVisible={handleToggleAudienceChat}
            />
          )}
        </div>
      )}

      {/* Dedicated Studio Audio Settings Mixer Modal */}
      {showAudioSettings && (
        <AudioSettingsModal
          muted={muted}
          voiceEnabled={voiceEnabled}
          audioMix={audioMix}
          activeHostName={getStudioHost(state.config.selectedHostId).name}
          onToggleMute={handleToggleMute}
          onToggleVoice={handleToggleVoice}
          onChangeAudioMix={handleChangeAudioMix}
          onResetAudioMix={handleResetAudioMix}
          onTestSfx={() => soundRef.current?.previewSfx()}
          onTestHostSpeech={() =>
            soundRef.current?.previewHostSpeech(
              getStudioHost(state.config.selectedHostId).name
            )
          }
          onTestCrowdCheer={() => soundRef.current?.previewCrowdCheer()}
          onClose={() => setShowAudioSettings(false)}
        />
      )}

      {/* Countries & World Geography 195-Country Explorer Modal */}
      {showCountriesExplorer && (
        <CountriesExplorerModal
          selectedSubtopic={state.config.countrySubtopic}
          onSelectSubtopicAndPlay={handleSelectCountrySubtopicAndPlay}
          onClose={() => setShowCountriesExplorer(false)}
        />
      )}

      {/* Focused Studio Pause Modal */}
      {state.isPaused && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Game paused"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#040714]/85 p-4"
        >
          <div className="trc-panel-strong w-full max-w-md rounded-2xl p-6 text-center">
            <div className="text-xs font-semibold uppercase tracking-[0.2em] text-[#F5B731]">
              Studio Break
            </div>
            <h2 className="trc-display mt-1 text-2xl font-extrabold text-white">
              Game Paused
            </h2>
            <p className="mt-2 text-sm text-slate-300">
              All studio clocks are frozen. Resume whenever you are ready.
            </p>

            <div className="mt-5 grid grid-cols-2 gap-3 text-center">
              <div className="rounded-xl bg-[#0A112A] border border-slate-800 p-3">
                <div className="text-xs text-slate-400">Your Score</div>
                <div
                  className={`trc-mono mt-0.5 text-xl font-bold ${
                    humanPlayer.score < 0 ? 'text-[#F97360]' : 'text-[#F5B731]'
                  }`}
                >
                  {formatScoreValue(humanPlayer.score)}
                </div>
              </div>
              <div className="rounded-xl bg-[#0A112A] border border-slate-800 p-3">
                <div className="text-xs text-slate-400">Current Rank</div>
                <div className="trc-mono mt-0.5 text-xl font-bold text-sky-300">
                  #{humanPlayer.rank}
                </div>
              </div>
            </div>

            <div className="mt-6 flex flex-col gap-2.5">
              <button
                type="button"
                onClick={() => dispatch({ type: 'TOGGLE_PAUSE', paused: false })}
                className="trc-btn-gold inline-flex w-full items-center justify-center gap-2 min-h-[48px] rounded-xl font-extrabold text-sm cursor-pointer"
              >
                <Play className="w-4 h-4 fill-current" aria-hidden="true" />
                <span>Resume Show</span>
              </button>

              <button
                type="button"
                onClick={handleReplay}
                className="trc-btn-ghost inline-flex w-full items-center justify-center gap-2 min-h-[46px] rounded-xl text-white font-semibold text-sm cursor-pointer"
              >
                <RotateCcw className="w-4 h-4 text-sky-300" aria-hidden="true" />
                <span>Restart Round</span>
              </button>

              <button
                type="button"
                onClick={handleReturnToLobby}
                className="trc-btn-ghost inline-flex w-full items-center justify-center gap-2 min-h-[46px] rounded-xl text-slate-200 font-semibold text-sm cursor-pointer"
              >
                <Home className="w-4 h-4 text-slate-400" aria-hidden="true" />
                <span>Return to Lobby</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
