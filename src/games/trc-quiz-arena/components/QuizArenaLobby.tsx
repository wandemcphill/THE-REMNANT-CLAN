import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  Award,
  Calendar,
  CheckCircle2,
  Flame,
  Gift,
  Globe,
  Play,
  RotateCcw,
  Sliders,
  Sparkles,
  Swords,
  Trophy,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  AchievementProgress,
  AvatarId,
  CompetitiveMode,
  DailyChallengeSpec,
  DailyProgress,
  GameConfig,
  LocalStats,
  TrcUserIdentity,
} from '../types';
import { CATEGORY_LABEL_MAP, DIFFICULTY_META } from '../data/categories';
import {
  getCountdownToNextUtcMidnight,
  getUpcomingDailyChallenges,
} from '../engine/dailyChallenge';
import { ACHIEVEMENTS } from '../engine/achievements';
import { getStudioHost, STUDIO_OUTFIT_MAP } from '../engine/cosmetics';
import { TrcBrandLockup } from './TrcBrandLockup';
import { QuizArenaHost } from './QuizArenaHost';
import { QuizModeSelection } from './QuizModeSelection';
import { QuizLeaderboardPanel } from './QuizLeaderboardPanel';
import { QuizAchievementsPanel } from './QuizAchievementsPanel';
import { ContestantAvatar } from './ContestantPodiums';
import { AraAvatarPicker } from './AraAvatarPicker';

interface QuizArenaLobbyProps {
  config: GameConfig;
  activeUser: TrcUserIdentity;
  stats: LocalStats;
  dailyChallenge: DailyChallengeSpec;
  dailyProgress: DailyProgress;
  achievementProgress: AchievementProgress;
  muted: boolean;
  voiceEnabled: boolean;
  totalBankCount: number;
  lockedCategory?: import('../types').SpecificCategoryId;
  initialLobbyTab?: 'play' | 'leaderboard' | 'badges';
  onSelectMode: (mode: CompetitiveMode) => void;
  onOpenTournaments: () => void;
  onOpenProfileStudio: () => void;
  onOpenCountriesExplorer: () => void;
  onSelectAvatar: (avatarId: AvatarId) => void;
  onStartDailyChallenge: (skipIntro: boolean) => void;
  onToggleMute: () => void;
  onToggleVoice: () => void;
  onOpenAudioSettings: () => void;
  onClearStats: () => void;
  onExit?: () => void;
}

export const QuizArenaLobby: React.FC<QuizArenaLobbyProps> = ({
  config,
  activeUser,
  stats,
  dailyChallenge,
  dailyProgress,
  achievementProgress,
  muted,
  voiceEnabled,
  totalBankCount,
  lockedCategory,
  initialLobbyTab = 'play',
  onSelectMode,
  onOpenTournaments,
  onOpenProfileStudio,
  onOpenCountriesExplorer,
  onSelectAvatar,
  onStartDailyChallenge,
  onToggleMute,
  onToggleVoice: _onToggleVoice,
  onOpenAudioSettings,
  onClearStats,
  onExit,
}) => {
  const activeHost = getStudioHost(config.selectedHostId);
  const activeOutfit =
    STUDIO_OUTFIT_MAP[config.studioOutfitId ?? 'classic-navy'] ??
    STUDIO_OUTFIT_MAP['classic-navy'];
  const [activeTab, setActiveTab] = useState<'play' | 'leaderboard' | 'badges'>(
    initialLobbyTab
  );
  const [resetCountdown, setResetCountdown] = useState<string>(() =>
    getCountdownToNextUtcMidnight()
  );

  useEffect(() => {
    setActiveTab(initialLobbyTab);
  }, [initialLobbyTab]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setResetCountdown(getCountdownToNextUtcMidnight());
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const avgAccuracy =
    stats.totalAnswered > 0
      ? Math.round((stats.totalCorrect / stats.totalAnswered) * 100)
      : 0;

  const completedToday = dailyProgress.completedDateKeys.includes(
    dailyChallenge.dateKey
  );
  const todayBest = dailyProgress.dailyBestByDate[dailyChallenge.dateKey];
  const dailyCatMeta = CATEGORY_LABEL_MAP[dailyChallenge.category];
  const dailyDiffMeta = DIFFICULTY_META[dailyChallenge.difficulty];
  const upcomingRotation = getUpcomingDailyChallenges(dailyChallenge.dateKey, 4).slice(1);

  return (
    <div className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-6xl flex-col justify-between px-4 py-4 sm:px-6 sm:py-5">
      {/* Top Broadcast Bar */}
      <header className="flex flex-wrap items-center justify-between gap-2 sm:gap-3">
        <div className="shrink-0 whitespace-nowrap">
          <TrcBrandLockup compact />
        </div>

        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <div
            role="tablist"
            aria-label="Lobby views"
            className="hidden md:inline-flex items-center gap-1 rounded-xl bg-[#0B1330]/95 p-1 border border-slate-700/70"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'play'}
              data-testid="lobby-tab-play"
              onClick={() => setActiveTab('play')}
              className={`min-h-[36px] rounded-lg px-3.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'play'
                  ? 'bg-[#17306B] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Play Modes
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'leaderboard'}
              data-testid="lobby-tab-leaderboard"
              onClick={() => setActiveTab('leaderboard')}
              className={`min-h-[36px] rounded-lg px-3.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'leaderboard'
                  ? 'bg-[#17306B] text-white'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Leaderboard
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'badges'}
              data-testid="lobby-tab-badges"
              onClick={() => setActiveTab('badges')}
              className={`inline-flex items-center gap-1.5 min-h-[36px] rounded-lg px-3.5 text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
                activeTab === 'badges'
                  ? 'bg-[#17306B] text-[#FDE68A]'
                  : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Award className="w-3.5 h-3.5 text-[#F5B731]" aria-hidden="true" />
              <span>
                Badges ({achievementProgress.unlockedIds.length}/{ACHIEVEMENTS.length})
              </span>
            </button>
          </div>

          <button
            type="button"
            data-testid="nav-profile-studio-btn"
            onClick={onOpenProfileStudio}
            className="trc-btn-ghost inline-flex items-center gap-1.5 min-h-[42px] rounded-xl border border-sky-400/50 bg-[#0D1A42]/95 px-3 py-2 text-xs sm:text-sm font-bold text-white cursor-pointer whitespace-nowrap shrink-0"
          >
            <Sparkles className="w-4 h-4 text-[#F5B731]" aria-hidden="true" />
            <span className="hidden sm:inline">Profile Studio</span>
            <span className="sm:hidden">Profile</span>
          </button>

          <button
            type="button"
            data-testid="nav-tournaments-btn"
            onClick={onOpenTournaments}
            className="trc-btn-gold inline-flex items-center gap-1.5 min-h-[42px] rounded-xl px-3.5 py-2 text-xs sm:text-sm font-extrabold cursor-pointer whitespace-nowrap shrink-0"
          >
            <Swords className="w-4 h-4" aria-hidden="true" />
            <span>Tournaments</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute studio audio' : 'Mute studio audio'}
            className="trc-btn-ghost inline-flex items-center gap-1.5 min-h-[42px] rounded-xl px-3 sm:px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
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
            data-testid="open-audio-settings-btn"
            onClick={onOpenAudioSettings}
            aria-label="Open studio audio mixer settings"
            className={`inline-flex items-center gap-1.5 min-h-[42px] rounded-xl border px-3 py-2 text-xs sm:text-sm font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
              voiceEnabled
                ? 'border-[#F5B731]/75 bg-[#272010]/90 text-[#FDE68A]'
                : 'trc-btn-ghost text-slate-200'
            }`}
          >
            <Sliders className="w-4 h-4 text-[#F5B731]" aria-hidden="true" />
            <span className="hidden sm:inline">Audio Mixer</span>
            <span className="sm:hidden">Audio</span>
          </button>

          {onExit && (
            <button
              type="button"
              onClick={onExit}
              className="trc-btn-ghost inline-flex items-center min-h-[42px] rounded-xl px-3.5 py-2 text-xs sm:text-sm font-semibold text-slate-200 cursor-pointer whitespace-nowrap shrink-0"
            >
              Exit
            </button>
          )}
        </div>
      </header>

      {/* Mobile Tab Switcher */}
      <div
        role="tablist"
        aria-label="Mobile lobby tabs"
        className="mt-3 flex md:hidden items-center gap-1 rounded-xl bg-[#0B1330]/95 p-1 border border-slate-700/70"
      >
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'play'}
          onClick={() => setActiveTab('play')}
          className={`flex-1 min-h-[38px] rounded-lg px-2 text-xs font-bold cursor-pointer ${
            activeTab === 'play' ? 'bg-[#17306B] text-white' : 'text-slate-400'
          }`}
        >
          Play Modes
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'leaderboard'}
          onClick={() => setActiveTab('leaderboard')}
          className={`flex-1 min-h-[38px] rounded-lg px-2 text-xs font-bold cursor-pointer ${
            activeTab === 'leaderboard' ? 'bg-[#17306B] text-white' : 'text-slate-400'
          }`}
        >
          Leaderboard
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === 'badges'}
          onClick={() => setActiveTab('badges')}
          className={`flex-1 min-h-[38px] rounded-lg px-2 text-xs font-bold cursor-pointer ${
            activeTab === 'badges' ? 'bg-[#17306B] text-[#FDE68A]' : 'text-slate-400'
          }`}
        >
          Badges ({achievementProgress.unlockedIds.length})
        </button>
      </div>

      {/* Main Content */}
      <main className="my-4 sm:my-5 flex flex-col gap-5">
        {activeTab === 'leaderboard' ? (
          <QuizLeaderboardPanel
            dailyChallenge={dailyChallenge}
            dailyProgress={dailyProgress}
            playerName={activeUser.displayName}
            localBestScore={stats.bestScore}
            localTotalCorrect={stats.totalCorrect}
            localTotalAnswered={stats.totalAnswered}
            onOpenProfileStudio={onOpenProfileStudio}
            onClearStats={onClearStats}
            onPlayDaily={() => onStartDailyChallenge(false)}
          />
        ) : activeTab === 'badges' ? (
          <QuizAchievementsPanel progress={achievementProgress} />
        ) : (
          <>
            {/* PRIMARY ENTRANCE HERO: UNMISTAKABLE TWO-MODE SELECTION */}
            <QuizModeSelection
              selectedMode={config.competitiveMode}
              onSelectMode={onSelectMode}
            />

            {/* MULTIPLAYER TOURNAMENTS SHOWCASE BANNER (Up to 60 Players) */}
            <section
              data-testid="lobby-tournaments-banner"
              aria-label="Multiplayer Tournaments"
              className="rounded-2xl border-2 border-sky-400/55 bg-gradient-to-r from-[#0E1E4E]/95 via-[#181748]/95 to-[#281A10]/95 p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4"
            >
              <div className="min-w-0">
                <div className="inline-flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.2em] text-[#F5B731]">
                  <Swords className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{lockedCategory === 'english-language' ? 'IELTS Prep Quiz · English tournaments' : 'Multiplayer Elimination Platform · Up to 60 Competitors'}</span>
                </div>
                <h2 className="trc-display mt-1 text-lg sm:text-2xl font-extrabold text-white">
                  {lockedCategory === 'english-language' ? 'IELTS Prep Quiz Tournaments &amp; Live Spectators' : 'User-Created Tournaments &amp; Live Spectator Broadcasts'}
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-slate-200 max-w-2xl">
                  {lockedCategory === 'english-language'
                    ? 'Compete in English-only brackets across Speed Challenge, Risk &amp; Reward, and Elada Ladder. Invite players, challenge computer opponents, or watch the live room as a spectator.'
                    : 'Host or join 1v1, 3-player, 4-player, and 6-player elimination brackets in Speed Challenge, Risk &amp; Reward, or Elada Ladder Match — with 6-digit locked rooms, simulated Coin prize pools, and view-only spectator streams.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  data-testid="lobby-enter-tournaments-btn"
                  onClick={onOpenTournaments}
                  className="trc-btn-gold inline-flex items-center justify-center gap-2 min-h-[46px] rounded-xl px-5 py-2.5 text-sm font-extrabold cursor-pointer whitespace-nowrap"
                >
                  <Users className="w-4 h-4" aria-hidden="true" />
                  <span>Open Tournaments Hub</span>
                  <ArrowRight className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            </section>

            {/* TRC ACCOUNT IDENTITY, PROFILE STUDIO & 195-COUNTRY ATLAS BAR */}
            <section
              data-testid="lobby-avatar-picker-section"
              aria-label="TRC Profile Studio and Ara 3D Character"
              className="trc-panel-strong rounded-2xl p-4 sm:p-5 flex flex-col gap-4"
            >
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 pb-3 border-b border-white/10">
                <div className="flex items-center gap-3 min-w-0">
                  <ContestantAvatar
                    avatarId={config.playerAvatarId}
                    accentHex={activeOutfit.accentHex}
                    outfitId={config.studioOutfitId}
                    size={52}
                    label={activeUser.displayName}
                  />
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-emerald-300">
                      <UserCheck className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>TRC Account Identity</span>
                    </div>
                    <div className="trc-display text-base sm:text-lg font-extrabold text-white truncate">
                      {activeUser.displayName}{' '}
                      {activeUser.handle && (
                        <span className="trc-mono text-xs font-medium text-slate-400">
                          {activeUser.handle}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-300">
                      Host: <strong style={{ color: activeHost.accentHex }}>{activeHost.name}</strong> ({activeHost.personalityTag}) · Outfit: <strong className="text-white">{activeOutfit.name}</strong>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {!lockedCategory && <button
                    type="button"
                    data-testid="lobby-open-countries-atlas-btn"
                    onClick={onOpenCountriesExplorer}
                    className="trc-btn-ghost inline-flex items-center gap-1.5 min-h-[42px] rounded-xl border border-emerald-400/50 bg-[#0A2520]/85 px-3.5 py-2 text-xs sm:text-sm font-bold text-emerald-200 cursor-pointer whitespace-nowrap"
                  >
                    <Globe className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                    <span>195 Countries Atlas</span>
                  </button>}
                  <button
                    type="button"
                    data-testid="lobby-open-profile-studio-btn"
                    onClick={onOpenProfileStudio}
                    className="trc-btn-gold inline-flex items-center gap-1.5 min-h-[42px] rounded-xl px-4 py-2 text-xs sm:text-sm font-extrabold cursor-pointer whitespace-nowrap"
                  >
                    <Sparkles className="w-4 h-4" aria-hidden="true" />
                    <span>Customize Outfits &amp; Host</span>
                  </button>
                </div>
              </div>

              <AraAvatarPicker
                selectedAvatarId={config.playerAvatarId}
                onSelectAvatar={onSelectAvatar}
              />
            </section>

            {/* Secondary Studio Row: Host Chidi + Daily Featured Challenge + Personal Stats */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
              {/* Featured Daily Challenge */}
              {!lockedCategory && <section
                data-testid="daily-challenge-card"
                aria-label="Daily featured trivia challenge"
                className="lg:col-span-7 trc-panel-gold rounded-2xl p-4 sm:p-5 flex flex-col justify-between"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#F5B731]">
                      <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>
                        Daily Featured · Edition #{dailyChallenge.editionNumber}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">
                        ·
                      </span>
                      <span
                        data-testid="daily-reset-timer"
                        className="trc-mono text-sky-300"
                      >
                        Resets {resetCountdown}
                      </span>
                    </div>
                    <h2 className="trc-display mt-1 text-lg sm:text-xl font-extrabold text-white">
                      {dailyChallenge.title}
                    </h2>
                    <p className="mt-0.5 text-xs sm:text-sm text-slate-300">
                      {dailyChallenge.tagline} ·{' '}
                      <span style={{ color: dailyCatMeta?.accentHex ?? '#38BDF8' }}>
                        {dailyCatMeta?.shortLabel ?? dailyChallenge.category}
                      </span>{' '}
                      · {dailyChallenge.questionCount} Qs · {dailyDiffMeta.label}
                    </p>
                  </div>
                  {completedToday && (
                    <CheckCircle2
                      className="w-6 h-6 text-emerald-400 shrink-0"
                      aria-label="Completed today"
                    />
                  )}
                </div>

                {/* Compact Daily Rotating Schedule Preview */}
                <div
                  data-testid="daily-rotation-preview"
                  className="mt-3 grid grid-cols-3 gap-2"
                >
                  {upcomingRotation.map((spec, idx) => {
                    const cat = CATEGORY_LABEL_MAP[spec.category];
                    return (
                      <div
                        key={spec.dateKey}
                        className="rounded-xl border border-white/10 bg-[#0A112A]/85 px-2.5 py-2 min-w-0"
                      >
                        <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                          {idx === 0 ? 'Tomorrow' : `In ${idx + 1}d`} · #{spec.editionNumber}
                        </div>
                        <div
                          className="mt-0.5 text-[11px] font-bold truncate"
                          style={{ color: cat?.accentHex ?? '#38BDF8' }}
                        >
                          {spec.title}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-3.5 flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-white/10">
                  <div className="flex flex-wrap items-center gap-4 text-xs">
                    <div className="flex items-center gap-1.5">
                      <Gift className="w-4 h-4 text-emerald-300" aria-hidden="true" />
                      <span className="trc-mono font-bold text-emerald-300">
                        {completedToday && todayBest
                          ? `Today: ${todayBest.totalScore} pts`
                          : `Up to +${dailyChallenge.maxBonusPoints} bonus`}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Flame className="w-4 h-4 text-[#F5B731]" aria-hidden="true" />
                      <span
                        data-testid="daily-streak-readout"
                        className="trc-mono font-bold text-[#FDE68A]"
                      >
                        {dailyProgress.currentStreak}{' '}
                        {dailyProgress.currentStreak === 1 ? 'Day' : 'Days'} Streak
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      data-testid="play-daily-btn"
                      onClick={() => onStartDailyChallenge(false)}
                      className="trc-btn-gold inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-xl px-4 py-2 text-xs sm:text-sm font-extrabold cursor-pointer whitespace-nowrap"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                      <span>
                        {completedToday ? 'Replay Daily' : 'Play Daily'}
                      </span>
                    </button>
                    <button
                      type="button"
                      data-testid="open-leaderboard-btn"
                      onClick={() => setActiveTab('leaderboard')}
                      className="trc-btn-ghost inline-flex items-center justify-center gap-1.5 min-h-[42px] rounded-xl px-3.5 py-2 text-xs font-semibold text-white cursor-pointer whitespace-nowrap"
                    >
                      <Trophy className="w-3.5 h-3.5 text-[#F5B731]" aria-hidden="true" />
                      <span>Board</span>
                    </button>
                  </div>
                </div>
              </section>}

              {/* Active Selected Host + Local Device Stats */}
              <div className={lockedCategory === "english-language" ? "lg:col-span-12 flex flex-col gap-3" : "lg:col-span-5 flex flex-col gap-3"}>
                <QuizArenaHost mood="welcoming" hostId={config.selectedHostId} compact />

                <section
                  aria-label="Personal Best — This Device"
                  className="trc-panel rounded-2xl p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Trophy className="w-4 h-4 text-[#F5B731]" aria-hidden="true" />
                      <h2 className="trc-display text-xs sm:text-sm font-bold text-white">
                        Personal Best ({totalBankCount.toLocaleString()} {lockedCategory === 'english-language' ? 'English Questions' : 'Verified Qs'})
                      </h2>
                    </div>
                    {(stats.gamesPlayed > 0 ||
                      dailyProgress.completedDateKeys.length > 0) && (
                      <button
                        type="button"
                        onClick={onClearStats}
                        className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 hover:text-[#F97360] cursor-pointer whitespace-nowrap"
                      >
                        <RotateCcw className="w-3 h-3" aria-hidden="true" />
                        Reset
                      </button>
                    )}
                  </div>

                  <div className="mt-2.5 grid grid-cols-4 gap-2 text-center">
                    <div className="rounded-xl bg-[#0A112A]/85 px-2 py-1.5 border border-slate-800/80">
                      <div className="text-[10px] text-slate-400">Best</div>
                      <div
                        data-testid="local-best-score"
                        className="trc-mono text-sm font-bold text-[#F5B731]"
                      >
                        {stats.bestScore}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#0A112A]/85 px-2 py-1.5 border border-slate-800/80">
                      <div className="text-[10px] text-slate-400">Bonus</div>
                      <div className="trc-mono text-sm font-bold text-emerald-300">
                        +{dailyProgress.totalBonusEarned}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#0A112A]/85 px-2 py-1.5 border border-slate-800/80">
                      <div className="text-[10px] text-slate-400">Shows</div>
                      <div className="trc-mono text-sm font-bold text-white">
                        {stats.gamesPlayed}
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#0A112A]/85 px-2 py-1.5 border border-slate-800/80">
                      <div className="text-[10px] text-slate-400">Accuracy</div>
                      <div className="trc-mono text-sm font-bold text-sky-300">
                        {avgAccuracy}%
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          </>
        )}
      </main>

      <footer className="text-center text-xs text-slate-400 py-1">
        Keys A–D or 1–4 Answer · S Skip (Risk &amp; Reward) · F 50/50 · H Audience · M Mute · Esc Pause
      </footer>
    </div>
  );
};
