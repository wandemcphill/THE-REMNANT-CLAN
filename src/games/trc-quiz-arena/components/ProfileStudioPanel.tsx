import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  Award,
  Check,
  Crown,
  Eye,
  Lock,
  Mic2,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  Trophy,
  UserCheck,
} from 'lucide-react';
import type {
  AchievementProgress,
  AvatarId,
  DailyProgress,
  HostId,
  HostMood,
  LocalStats,
  StudioNameplateId,
  StudioOutfitId,
  TrcUserIdentity,
} from '../types';
import { SELECTABLE_ARA_AVATARS } from '../config/scoringConfig';
import {
  STUDIO_HOSTS,
  STUDIO_NAMEPLATE_MAP,
  STUDIO_NAMEPLATES,
  STUDIO_OUTFIT_MAP,
  STUDIO_OUTFITS,
  type CosmeticUnlockContext,
} from '../engine/cosmetics';
import { ACHIEVEMENTS } from '../engine/achievements';
import { DEMO_TRC_ACCOUNTS } from '../identity/trcIdentity';
import { TrcBrandLockup } from './TrcBrandLockup';
import { ContestantAvatar } from './ContestantPodiums';
import { QuizArenaHost } from './QuizArenaHost';

type PreviewContextTab =
  | 'podium'
  | 'lobby'
  | 'gameplay'
  | 'scoreboard'
  | 'bracket'
  | 'results';

interface ProfileStudioPanelProps {
  activeUser: TrcUserIdentity;
  isHostManagedAccount: boolean;
  selectedAvatarId: AvatarId;
  selectedHostId: HostId;
  selectedOutfitId: StudioOutfitId;
  selectedNameplateId: StudioNameplateId;
  adminGrantedOutfitIds?: StudioOutfitId[];
  adminGrantedNameplateIds?: StudioNameplateId[];
  stats: LocalStats;
  achievements: AchievementProgress;
  dailyProgress: DailyProgress;
  seenQuestionCount: number;
  onSelectAvatar: (avatarId: AvatarId) => void;
  onSelectHost: (hostId: HostId) => void;
  onSelectOutfit: (outfitId: StudioOutfitId) => void;
  onSelectNameplate: (nameplateId: StudioNameplateId) => void;
  onSwitchDemoAccount?: (accountId: string | 'guest') => void;
  onBack: () => void;
}

const PREVIEW_TABS: readonly { id: PreviewContextTab; label: string }[] = [
  { id: 'podium', label: 'Contestant Podium' },
  { id: 'lobby', label: 'Lobby Card' },
  { id: 'gameplay', label: 'Live Gameplay' },
  { id: 'scoreboard', label: 'Scoreboard' },
  { id: 'bracket', label: 'Tournament Bracket' },
  { id: 'results', label: 'Championship Results' },
];

const HOST_PREVIEW_MOODS: readonly { mood: HostMood; label: string }[] = [
  { mood: 'welcoming', label: 'Welcome' },
  { mood: 'correct', label: 'Correct Answer' },
  { mood: 'incorrect', label: 'Wrong Answer' },
  { mood: 'tournament-intro', label: 'Tournament' },
  { mood: 'briefcase-claimed', label: 'Champion Finale' },
];

export const ProfileStudioPanel: React.FC<ProfileStudioPanelProps> = ({
  activeUser,
  isHostManagedAccount,
  selectedAvatarId,
  selectedHostId,
  selectedOutfitId,
  selectedNameplateId,
  adminGrantedOutfitIds = [],
  adminGrantedNameplateIds = [],
  stats,
  achievements,
  dailyProgress,
  seenQuestionCount,
  onSelectAvatar,
  onSelectHost,
  onSelectOutfit,
  onSelectNameplate,
  onSwitchDemoAccount,
  onBack,
}) => {
  const [previewOutfitId, setPreviewOutfitId] = useState<StudioOutfitId | null>(null);
  const [previewNameplateId, setPreviewNameplateId] = useState<StudioNameplateId | null>(null);
  const [previewTab, setPreviewTab] = useState<PreviewContextTab>('podium');
  const [hostPreviewMood, setHostPreviewMood] = useState<HostMood>('welcoming');

  const isGuest = !activeUser.isAuthenticated;
  const authoritativeName = isGuest ? 'Guest Player' : activeUser.displayName;

  const unlockCtx: CosmeticUnlockContext = useMemo(
    () => ({
      stats,
      achievements,
      dailyProgress,
      isGuest,
      adminGrantedOutfitIds,
      adminGrantedNameplateIds,
    }),
    [stats, achievements, dailyProgress, isGuest, adminGrantedOutfitIds, adminGrantedNameplateIds]
  );

  const activeOutfitId = previewOutfitId ?? selectedOutfitId;
  const activeNameplateId = previewNameplateId ?? selectedNameplateId;
  const activeOutfit = STUDIO_OUTFIT_MAP[activeOutfitId] ?? STUDIO_OUTFIT_MAP['classic-navy'];
  const activeNameplate =
    STUDIO_NAMEPLATE_MAP[activeNameplateId] ?? STUDIO_NAMEPLATE_MAP['studio-standard'];
  const selectedAvatarMeta =
    SELECTABLE_ARA_AVATARS.find((a) => a.id === selectedAvatarId) ?? SELECTABLE_ARA_AVATARS[0];

  const isPreviewingLockedOutfit =
    previewOutfitId !== null && !STUDIO_OUTFIT_MAP[previewOutfitId]?.isUnlocked(unlockCtx);
  const isPreviewingLockedNameplate =
    previewNameplateId !== null &&
    !STUDIO_NAMEPLATE_MAP[previewNameplateId]?.isUnlocked(unlockCtx);
  const hasUnsavedPreview = previewOutfitId !== null || previewNameplateId !== null;

  const unlockedOutfitCount = STUDIO_OUTFITS.filter((o) => o.isUnlocked(unlockCtx)).length;
  const unlockedNameplateCount = STUDIO_NAMEPLATES.filter((n) => n.isUnlocked(unlockCtx)).length;
  const accuracyPercent =
    stats.totalAnswered > 0 ? Math.round((stats.totalCorrect / stats.totalAnswered) * 100) : 0;

  return (
    <div
      data-testid="profile-studio-screen"
      className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-6xl flex-col justify-between px-4 py-4 sm:px-6 sm:py-6 trc-panel-enter"
    >
      <div>
        {/* Top Broadcast Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-white/10">
          <div className="flex items-center gap-3">
            <button
              type="button"
              data-testid="profile-studio-back-btn"
              onClick={onBack}
              className="trc-btn-ghost inline-flex items-center gap-1.5 min-h-[40px] rounded-xl px-3.5 text-xs sm:text-sm font-semibold text-slate-200 cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4 text-sky-300" aria-hidden="true" />
              <span>Back to Lobby</span>
            </button>
            <TrcBrandLockup compact />
          </div>

          <div
            data-testid="trc-account-pill"
            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-xs ${
              isGuest
                ? 'border-amber-400/50 bg-amber-950/50'
                : 'border-emerald-400/45 bg-[#0A2520]/90'
            }`}
          >
            <UserCheck
              className={`w-4 h-4 shrink-0 ${isGuest ? 'text-amber-300' : 'text-emerald-300'}`}
              aria-hidden="true"
            />
            <span className="font-bold text-white">{authoritativeName}</span>
            {!isGuest && activeUser.handle && (
              <span className="trc-mono text-[11px] text-emerald-300">{activeUser.handle}</span>
            )}
            {isGuest && (
              <span className="trc-mono text-[10px] uppercase tracking-wider text-amber-200">
                Preview Only
              </span>
            )}
          </div>
        </header>

        {/* Page Title */}
        <div className="mt-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <div className="text-[11px] font-extrabold uppercase tracking-[0.22em] text-[#F5B731]">
              Contestant Identity &amp; Studio Appearance
            </div>
            <h1
              data-testid="profile-studio-title"
              className="trc-display mt-0.5 text-2xl sm:text-3xl font-black tracking-tight text-white"
            >
              MY QUIZ ARENA PROFILE
            </h1>
          </div>
          <div className="text-xs text-slate-300">
            All studio cosmetics unlock through gameplay, streaks, achievements &amp; TRC awards — never paid.
          </div>
        </div>

        {/* Live Appearance Preview + TRC Account Identity */}
        <section className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          {/* Large Live Multi-Context Preview */}
          <div
            data-testid="profile-live-preview"
            className={`lg:col-span-7 rounded-2xl border-2 p-4 sm:p-5 flex flex-col justify-between ${activeOutfit.podiumTintClass}`}
          >
            <div>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="inline-flex items-center gap-1.5 text-[11px] font-extrabold uppercase tracking-[0.18em] text-[#F5B731]">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Live Stage Appearance Preview</span>
                </div>
                {hasUnsavedPreview && (
                  <button
                    type="button"
                    data-testid="reset-cosmetic-preview-btn"
                    onClick={() => {
                      setPreviewOutfitId(null);
                      setPreviewNameplateId(null);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-300/60 bg-amber-950/70 px-2.5 py-1 text-[11px] font-bold text-amber-100 hover:bg-amber-900/70 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" aria-hidden="true" />
                    <span>Reset to Equipped</span>
                  </button>
                )}
              </div>

              {(isPreviewingLockedOutfit || isPreviewingLockedNameplate) && (
                <div
                  data-testid="locked-preview-notice"
                  className="mt-2.5 flex items-center gap-2 rounded-xl border border-amber-400/50 bg-[#2A1D0A]/90 px-3 py-2 text-xs text-amber-100"
                >
                  <Eye className="w-4 h-4 text-[#F5B731] shrink-0" aria-hidden="true" />
                  <span>
                    Previewing locked cosmetic. Meet the unlock condition below to equip it on live
                    stages.
                  </span>
                </div>
              )}

              {/* Context Switcher Tabs */}
              <div
                role="tablist"
                aria-label="Preview appearance across arena screens"
                className="mt-3 flex flex-wrap gap-1.5"
              >
                {PREVIEW_TABS.map((tab) => {
                  const active = previewTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      data-testid={`preview-tab-${tab.id}`}
                      onClick={() => setPreviewTab(tab.id)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#F5B731] text-[#070B1A]'
                          : 'bg-[#081028]/85 text-slate-300 border border-white/10 hover:text-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {/* Rendered Preview Stage */}
              <div className="mt-4 rounded-xl border border-white/10 bg-[#070D24]/85 p-4">
                {previewTab === 'podium' && (
                  <div className="flex flex-col sm:flex-row items-center gap-5">
                    <ContestantAvatar
                      avatarId={selectedAvatarId}
                      accentHex={selectedAvatarMeta.accentHex}
                      outfitId={activeOutfitId}
                      size={96}
                      label={authoritativeName}
                    />
                    <div className="min-w-0 flex-1 w-full text-center sm:text-left">
                      <div className="text-[11px] uppercase tracking-wider text-slate-400">
                        Live Contestant Podium · Fixed TRC Account Name
                      </div>
                      <div
                        data-testid="preview-nameplate"
                        className={`mt-1.5 rounded-xl border px-3.5 py-2.5 ${activeNameplate.bannerClass}`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span
                            className={`trc-display text-lg sm:text-xl font-extrabold truncate ${activeNameplate.textClass}`}
                          >
                            {authoritativeName}
                          </span>
                          <span
                            style={{ color: activeNameplate.accentHex }}
                            className="trc-mono text-xs font-black tracking-wider shrink-0"
                          >
                            {activeNameplate.emblemText} #1
                          </span>
                        </div>
                      </div>
                      <div className="mt-2.5 flex flex-wrap items-center justify-center sm:justify-start gap-x-4 gap-y-1 text-xs text-slate-300">
                        <span>
                          Avatar: <strong className="text-white">{selectedAvatarMeta.name}</strong>
                        </span>
                        <span>
                          Outfit:{' '}
                          <strong style={{ color: activeOutfit.accentHex }}>
                            {activeOutfit.name}
                          </strong>
                        </span>
                        <span>
                          Nameplate:{' '}
                          <strong style={{ color: activeNameplate.accentHex }}>
                            {activeNameplate.name}
                          </strong>
                        </span>
                      </div>
                    </div>
                  </div>
                )}

                {previewTab === 'lobby' && (
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <ContestantAvatar
                        avatarId={selectedAvatarId}
                        accentHex={selectedAvatarMeta.accentHex}
                        outfitId={activeOutfitId}
                        size={60}
                        label={authoritativeName}
                      />
                      <div className="min-w-0">
                        <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300">
                          Ready in TRC Quiz Arena Lobby
                        </div>
                        <div className={`mt-1 rounded-lg border px-2.5 py-1 ${activeNameplate.bannerClass}`}>
                          <span className={`trc-display text-sm font-extrabold ${activeNameplate.textClass}`}>
                            {authoritativeName}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="text-right text-xs text-slate-300 shrink-0">
                      <div className="trc-mono font-bold text-[#F5B731]">{stats.gamesPlayed} Games</div>
                      <div className="text-[11px] text-slate-400">{activeOutfit.collarBadge}</div>
                    </div>
                  </div>
                )}

                {previewTab === 'gameplay' && (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-[#F5B731]/50 bg-[#1B150A]/80 p-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <ContestantAvatar
                        avatarId={selectedAvatarId}
                        accentHex={selectedAvatarMeta.accentHex}
                        outfitId={activeOutfitId}
                        size={56}
                        label={authoritativeName}
                      />
                      <div className="min-w-0">
                        <div className="text-[10px] font-black uppercase tracking-wider text-[#FDE68A]">
                          LOCKED IN 3.2s · PERFECT SPEED
                        </div>
                        <div className={`mt-1 rounded-lg border px-2.5 py-1 ${activeNameplate.bannerClass}`}>
                          <span className={`trc-display text-sm font-bold ${activeNameplate.textClass}`}>
                            {authoritativeName}
                          </span>
                        </div>
                      </div>
                    </div>
                    <div className="trc-mono text-xl font-black text-emerald-300 shrink-0">
                      +200
                    </div>
                  </div>
                )}

                {previewTab === 'scoreboard' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-3 rounded-xl border border-[#F5B731]/65 bg-[#1C160B]/85 px-3 py-2">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <span className="trc-mono text-sm font-black text-[#F5B731]">#1</span>
                        <ContestantAvatar
                          avatarId={selectedAvatarId}
                          accentHex={selectedAvatarMeta.accentHex}
                          outfitId={activeOutfitId}
                          size={38}
                          label={authoritativeName}
                        />
                        <div className={`rounded-md border px-2 py-0.5 truncate ${activeNameplate.bannerClass}`}>
                          <span className={`trc-display text-xs font-bold ${activeNameplate.textClass}`}>
                            {authoritativeName}
                          </span>
                        </div>
                      </div>
                      <span className="trc-mono text-sm font-extrabold text-white">1,420 pts</span>
                    </div>
                  </div>
                )}

                {previewTab === 'bracket' && (
                  <div className="rounded-xl border border-sky-400/40 bg-[#0A1638]/90 p-3">
                    <div className="text-[10px] font-bold uppercase tracking-wider text-sky-300 mb-2">
                      Semi-Final Heat · Snapshot Locked at Registration
                    </div>
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <ContestantAvatar
                          avatarId={selectedAvatarId}
                          accentHex={selectedAvatarMeta.accentHex}
                          outfitId={activeOutfitId}
                          size={40}
                          label={authoritativeName}
                        />
                        <div className={`rounded-md border px-2.5 py-1 ${activeNameplate.bannerClass}`}>
                          <span className={`trc-display text-xs font-bold ${activeNameplate.textClass}`}>
                            {authoritativeName}
                          </span>
                        </div>
                      </div>
                      <span className="trc-mono text-xs font-extrabold text-emerald-300">
                        ADVANCES →
                      </span>
                    </div>
                  </div>
                )}

                {previewTab === 'results' && (
                  <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-[#F5B731] bg-gradient-to-r from-[#241B0B] via-[#171209] to-[#111C3D] p-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <ContestantAvatar
                        avatarId={selectedAvatarId}
                        accentHex={selectedAvatarMeta.accentHex}
                        outfitId={activeOutfitId}
                        size={60}
                        label={authoritativeName}
                      />
                      <div className="min-w-0">
                        <div className="inline-flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-[#FDE68A]">
                          <Trophy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>CHAMPIONSHIP WINNER</span>
                        </div>
                        <div className={`mt-1 rounded-lg border px-3 py-1 ${activeNameplate.bannerClass}`}>
                          <span className={`trc-display text-sm font-extrabold ${activeNameplate.textClass}`}>
                            {authoritativeName}
                          </span>
                        </div>
                      </div>
                    </div>
                    <span className="trc-mono text-xs font-black text-[#F5B731] shrink-0">
                      1ST PLACE
                    </span>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-white/10 text-xs text-slate-300">
              <div className="flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-300 shrink-0" aria-hidden="true" />
                <span>
                  Authoritative TRC account name is immutable across solo, daily, Ladder, and
                  tournament rooms.
                </span>
              </div>
            </div>
          </div>

          {/* TRC Account Identity Panel */}
          <div className="lg:col-span-5 trc-panel-strong rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-sky-300">
                Authoritative TRC Identity
              </div>
              <h2 className="trc-display mt-1 text-lg font-extrabold text-white">
                {authoritativeName}
              </h2>
              <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                {isGuest
                  ? 'Guest mode is limited to local preview and quick play. Guests cannot impersonate TRC members, earn persistent account-linked cosmetic unlocks, or register in multiplayer tournaments.'
                  : isHostManagedAccount
                    ? 'Signed in via your TRC member account. Your display name, cosmetics, and question history are bound strictly to this account.'
                    : 'Contestants always play with their authenticated TRC account public display name (no custom nickname overrides). Tournament identity is snapshotted at registration.'}
              </p>
            </div>

            {!isHostManagedAccount && onSwitchDemoAccount && (
              <div className="flex flex-col gap-2 pt-2 border-t border-white/10">
                <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Demo TRC Account Switcher
                </div>
                <div className="grid grid-cols-1 gap-1.5">
                  {DEMO_TRC_ACCOUNTS.map((acct) => {
                    const isCurrent = activeUser.isAuthenticated && activeUser.id === acct.id;
                    return (
                      <button
                        key={acct.id}
                        type="button"
                        data-testid={`switch-account-${acct.id}`}
                        onClick={() => {
                          setPreviewOutfitId(null);
                          setPreviewNameplateId(null);
                          onSwitchDemoAccount(acct.id);
                        }}
                        className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                          isCurrent
                            ? 'border-emerald-400/80 bg-emerald-950/50 text-white'
                            : 'border-slate-700/70 bg-[#0A112A] text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <div>
                          <div className="font-bold">{acct.displayName}</div>
                          <div className="trc-mono text-[10px] text-slate-400">{acct.handle}</div>
                        </div>
                        {isCurrent && <Check className="w-4 h-4 text-emerald-400 shrink-0" />}
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    data-testid="switch-account-guest"
                    onClick={() => {
                      setPreviewOutfitId(null);
                      setPreviewNameplateId(null);
                      onSwitchDemoAccount('guest');
                    }}
                    className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                      isGuest
                        ? 'border-amber-400/80 bg-amber-950/45 text-white'
                        : 'border-slate-700/70 bg-[#0A112A] text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <div>
                      <div className="font-bold">Guest Player (Preview Only)</div>
                      <div className="trc-mono text-[10px] text-slate-400">
                        No persistent unlocks · No real tournament entry
                      </div>
                    </div>
                    {isGuest && <Check className="w-4 h-4 text-amber-300 shrink-0" />}
                  </button>
                </div>
              </div>
            )}
          </div>
        </section>

        {/* SECTION 1: MY CONTESTANT AVATAR */}
        <section
          data-testid="my-contestant-avatar-section"
          className="mt-5 trc-panel-strong rounded-2xl p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-sky-300">
                Section 1 · My Contestant Avatar
              </div>
              <h2 className="trc-display mt-0.5 text-base sm:text-lg font-extrabold text-white">
                Ara 3D Contestant Character
              </h2>
            </div>
            <span className="text-xs text-slate-400">
              Updates across Lobby, Podiums, Ladder Stage &amp; Tournament Cards
            </span>
          </div>
          <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            {SELECTABLE_ARA_AVATARS.map((av) => {
              const active = selectedAvatarId === av.id;
              return (
                <button
                  key={av.id}
                  type="button"
                  data-testid={`studio-avatar-${av.id}`}
                  onClick={() => onSelectAvatar(av.id)}
                  style={
                    active
                      ? {
                          borderColor: av.accentHex,
                          background: `linear-gradient(160deg, ${av.accentHex}24 0%, rgba(10,16,40,0.97) 75%)`,
                        }
                      : undefined
                  }
                  className={`flex flex-col items-center rounded-xl border p-3 text-center transition-all cursor-pointer ${
                    active
                      ? 'text-white'
                      : 'border-slate-700/70 bg-[#0A112A]/90 text-slate-300 hover:border-slate-500'
                  }`}
                >
                  <ContestantAvatar
                    avatarId={av.id}
                    accentHex={av.accentHex}
                    outfitId={active ? activeOutfitId : undefined}
                    size={54}
                    label={av.name}
                  />
                  <div className="mt-2 trc-display text-xs font-bold text-white">{av.name}</div>
                  <div className="text-[10px] text-slate-400">{av.roleTitle}</div>
                </button>
              );
            })}
          </div>
        </section>

        {/* SECTION 2: STUDIO WARDROBE (10 OUTFITS) */}
        <section
          data-testid="studio-outfits-section"
          className="mt-5 trc-panel-strong rounded-2xl p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#F5B731]">
                Section 2 · Studio Outfits
              </div>
              <h2 className="trc-display mt-0.5 text-lg font-extrabold text-white">
                STUDIO WARDROBE
              </h2>
              <p className="text-xs text-slate-400">
                Preview any studio outfit on your character — equip unlocked outfits immediately
              </p>
            </div>
            <span className="trc-mono text-xs font-bold text-[#F5B731]">
              {unlockedOutfitCount}/{STUDIO_OUTFITS.length} Unlocked
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {STUDIO_OUTFITS.map((outfit) => {
              const unlocked = outfit.isUnlocked(unlockCtx);
              const equipped = selectedOutfitId === outfit.id;
              const isPreviewing = previewOutfitId === outfit.id;
              const progress = outfit.getProgress(unlockCtx);
              const pct = Math.min(100, Math.round((progress.current / Math.max(1, progress.target)) * 100));

              return (
                <div
                  key={outfit.id}
                  data-testid={`outfit-card-${outfit.id}`}
                  className={`flex flex-col justify-between rounded-xl border p-3 transition-all ${
                    equipped
                      ? 'border-[#F5B731] bg-[#241B0D]/95 text-white'
                      : isPreviewing
                        ? 'border-sky-400 bg-[#0E1E46]/95 text-white'
                        : unlocked
                          ? 'border-slate-700/70 bg-[#0A112A]/90 text-slate-200'
                          : 'border-slate-800/80 bg-[#070C1F]/85 text-slate-300'
                  }`}
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className="h-3.5 w-9 rounded-full border border-white/25"
                        style={{ background: outfit.ringGradient }}
                        aria-hidden="true"
                      />
                      <span
                        className={`text-[10px] font-extrabold uppercase tracking-wider ${
                          equipped
                            ? 'text-[#FDE68A]'
                            : unlocked
                              ? 'text-emerald-300'
                              : 'text-slate-400'
                        }`}
                      >
                        {equipped ? 'Equipped' : unlocked ? outfit.rarity : 'Locked'}
                      </span>
                    </div>

                    <div className="mt-2 trc-display text-sm font-bold text-white leading-snug">
                      {outfit.name}
                    </div>
                    <div className="text-[10px] font-semibold text-slate-400">
                      {outfit.collection}
                    </div>
                    <p className="mt-1 text-[11px] text-slate-300 leading-snug">
                      {outfit.description}
                    </p>
                  </div>

                  <div className="mt-3 pt-2 border-t border-white/10">
                    {/* Visible Unlock Progress */}
                    <div className="text-[10px] text-slate-400 leading-snug">
                      {progress.label}
                    </div>
                    {!unlocked && (
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full rounded-full bg-[#F5B731]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    )}

                    <div className="mt-2 flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid={`preview-outfit-${outfit.id}`}
                        onClick={() => setPreviewOutfitId(outfit.id)}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-white/15 bg-[#0C173A] px-2 py-1.5 text-[11px] font-bold text-slate-200 hover:border-sky-400/70 hover:text-white cursor-pointer"
                      >
                        <Eye className="w-3 h-3" aria-hidden="true" />
                        <span>Preview</span>
                      </button>
                      <button
                        type="button"
                        data-testid={`equip-outfit-${outfit.id}`}
                        disabled={!unlocked || equipped}
                        onClick={() => {
                          if (!unlocked) return;
                          setPreviewOutfitId(null);
                          onSelectOutfit(outfit.id);
                        }}
                        className={`flex-1 inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-extrabold ${
                          equipped
                            ? 'bg-[#F5B731]/20 text-[#FDE68A] border border-[#F5B731]/60 cursor-default'
                            : unlocked
                              ? 'trc-btn-gold cursor-pointer'
                              : 'border border-slate-800 bg-slate-900/70 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {equipped ? (
                          <>
                            <Check className="w-3 h-3" aria-hidden="true" />
                            <span>Active</span>
                          </>
                        ) : unlocked ? (
                          <span>Equip</span>
                        ) : (
                          <>
                            <Lock className="w-3 h-3" aria-hidden="true" />
                            <span>Locked</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* SECTION 3: NAMEPLATE COLLECTION (10 NAMEPLATES) */}
        <section
          data-testid="studio-nameplates-section"
          className="mt-5 trc-panel-strong rounded-2xl p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div>
              <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-sky-300">
                Section 3 · Broadcast Nameplates
              </div>
              <h2 className="trc-display mt-0.5 text-lg font-extrabold text-white">
                NAMEPLATE COLLECTION
              </h2>
              <p className="text-xs text-slate-400">
                Every nameplate displays your fixed TRC account name ({authoritativeName})
              </p>
            </div>
            <span className="trc-mono text-xs font-bold text-sky-300">
              {unlockedNameplateCount}/{STUDIO_NAMEPLATES.length} Unlocked
            </span>
          </div>

          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            {STUDIO_NAMEPLATES.map((plate) => {
              const unlocked = plate.isUnlocked(unlockCtx);
              const equipped = selectedNameplateId === plate.id;
              const isPreviewing = previewNameplateId === plate.id;
              const progress = plate.getProgress(unlockCtx);
              const pct = Math.min(100, Math.round((progress.current / Math.max(1, progress.target)) * 100));

              return (
                <div
                  key={plate.id}
                  data-testid={`nameplate-card-${plate.id}`}
                  className={`flex flex-col justify-between rounded-xl border p-3 transition-all ${
                    equipped
                      ? 'border-sky-400 bg-[#102454]/95 text-white'
                      : isPreviewing
                        ? 'border-[#F5B731] bg-[#211A0C]/95 text-white'
                        : unlocked
                          ? 'border-slate-700/70 bg-[#0A112A]/90 text-slate-200'
                          : 'border-slate-800/80 bg-[#070C1F]/85 text-slate-300'
                  }`}
                >
                  <div>
                    <div className={`rounded-lg border px-2.5 py-1.5 ${plate.bannerClass}`}>
                      <div className="flex items-center justify-between gap-1">
                        <span className={`trc-display text-xs font-bold truncate ${plate.textClass}`}>
                          {authoritativeName}
                        </span>
                        <span
                          style={{ color: plate.accentHex }}
                          className="trc-mono text-[9px] font-black tracking-wider shrink-0"
                        >
                          {plate.emblemText}
                        </span>
                      </div>
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-1">
                      <span className="trc-display text-sm font-bold text-white">
                        {plate.name}
                      </span>
                      {equipped ? (
                        <Crown className="w-3.5 h-3.5 text-[#F5B731] shrink-0" aria-hidden="true" />
                      ) : !unlocked ? (
                        <Lock className="w-3.5 h-3.5 text-slate-500 shrink-0" aria-hidden="true" />
                      ) : null}
                    </div>
                    <div className="text-[10px] text-slate-400">
                      {plate.rarity} · {plate.collection}
                    </div>
                  </div>

                  <div className="mt-3 pt-2 border-t border-white/10">
                    <div className="text-[10px] text-slate-400 leading-snug">{progress.label}</div>
                    {!unlocked && (
                      <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                        <div
                          className="h-full rounded-full bg-sky-400"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    )}

                    <div className="mt-2 flex items-center gap-1.5">
                      <button
                        type="button"
                        data-testid={`preview-nameplate-${plate.id}`}
                        onClick={() => setPreviewNameplateId(plate.id)}
                        className="flex-1 inline-flex items-center justify-center gap-1 rounded-lg border border-white/15 bg-[#0C173A] px-2 py-1.5 text-[11px] font-bold text-slate-200 hover:border-sky-400/70 hover:text-white cursor-pointer"
                      >
                        <Eye className="w-3 h-3" aria-hidden="true" />
                        <span>Preview</span>
                      </button>
                      <button
                        type="button"
                        data-testid={`equip-nameplate-${plate.id}`}
                        disabled={!unlocked || equipped}
                        onClick={() => {
                          if (!unlocked) return;
                          setPreviewNameplateId(null);
                          onSelectNameplate(plate.id);
                        }}
                        className={`flex-1 inline-flex items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-extrabold ${
                          equipped
                            ? 'bg-sky-400/20 text-sky-200 border border-sky-400/60 cursor-default'
                            : unlocked
                              ? 'trc-btn-gold cursor-pointer'
                              : 'border border-slate-800 bg-slate-900/70 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        {equipped ? (
                          <>
                            <Check className="w-3 h-3" aria-hidden="true" />
                            <span>Active</span>
                          </>
                        ) : unlocked ? (
                          <span>Equip</span>
                        ) : (
                          <>
                            <Lock className="w-3 h-3" aria-hidden="true" />
                            <span>Locked</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* SECTION 4: MY SELECTED HOST — CHOOSE YOUR HOST */}
        <section
          data-testid="host-selector-section"
          aria-label="Choose your broadcast host"
          className="mt-5 trc-panel-strong rounded-2xl p-4 sm:p-5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-white/10">
            <div>
              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-[#F5B731]">
                <Mic2 className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Section 4 · My Selected Host</span>
              </div>
              <h2 className="trc-display mt-0.5 text-lg font-extrabold text-white">
                CHOOSE YOUR HOST
              </h2>
            </div>
            <span className="text-xs text-slate-300">
              Permanent character names · Distinct studio personalities across solo, daily &amp;
              tournament shows
            </span>
          </div>

          <div
            role="radiogroup"
            aria-label="Select studio host"
            className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
          >
            {STUDIO_HOSTS.map((host) => {
              const active = selectedHostId === host.id;
              return (
                <button
                  key={host.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  data-testid={`select-host-${host.id}`}
                  onClick={() => onSelectHost(host.id)}
                  style={
                    active
                      ? {
                          borderColor: host.accentHex,
                          boxShadow: `0 8px 26px ${host.accentHex}30`,
                          background: `linear-gradient(160deg, ${host.accentHex}22 0%, rgba(10,16,40,0.98) 75%)`,
                        }
                      : undefined
                  }
                  className={`flex flex-col justify-between rounded-2xl border p-3.5 text-left transition-all cursor-pointer ${
                    active
                      ? 'text-white'
                      : 'border-slate-700/70 bg-[#0A112A]/90 text-slate-200 hover:border-slate-500'
                  }`}
                >
                  <div>
                    <div className="flex items-center gap-3">
                      <div
                        style={{ borderColor: host.accentHex }}
                        className="h-14 w-14 shrink-0 overflow-hidden rounded-full border-2 bg-[#0B1330]"
                      >
                        <img
                          src={host.portraitSrc}
                          alt={`${host.name} — ${host.archetype}`}
                          className="h-full w-full object-cover scale-[1.06]"
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="trc-display text-base font-extrabold text-white">
                            {host.name}
                          </span>
                          {active && (
                            <Check
                              className="w-4 h-4 shrink-0"
                              style={{ color: host.accentHex }}
                            />
                          )}
                        </div>
                        <div
                          className="text-[11px] font-bold"
                          style={{ color: host.accentHex }}
                        >
                          {host.archetype}
                        </div>
                        <div className="text-[10px] text-slate-400">{host.title}</div>
                      </div>
                    </div>

                    <p className="mt-2.5 text-xs text-slate-300 leading-relaxed">{host.bio}</p>
                    <p className="mt-1.5 text-[10px] text-slate-400">
                      Stage Presence: {host.stagePosture}
                    </p>
                  </div>

                  <div className="mt-3 rounded-xl border border-white/10 bg-[#070D24]/90 p-2.5 text-[11px] italic text-slate-200">
                    “{host.sampleQuote}”
                  </div>
                </button>
              );
            })}
          </div>

          {/* Interactive Host Performance Preview */}
          <div className="mt-4 rounded-xl border border-white/10 bg-[#070D24]/85 p-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <span className="text-[11px] font-extrabold uppercase tracking-wider text-sky-300">
                Live Host Performance Preview
              </span>
              <div className="flex flex-wrap gap-1.5">
                {HOST_PREVIEW_MOODS.map((item) => {
                  const active = hostPreviewMood === item.mood;
                  return (
                    <button
                      key={item.mood}
                      type="button"
                      data-testid={`host-preview-mood-${item.mood}`}
                      onClick={() => setHostPreviewMood(item.mood)}
                      className={`rounded-lg px-2.5 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#F5B731] text-[#070B1A]'
                          : 'border border-white/10 bg-[#0D1636] text-slate-300 hover:text-white'
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <QuizArenaHost
              mood={hostPreviewMood}
              hostId={selectedHostId}
              context={{
                pointsEarned: 185,
                winnerName: authoritativeName,
                tournamentTitle: 'Lagos Prime-Time Championship',
              }}
              compact
            />
          </div>
        </section>

        {/* SECTIONS 5 & 6: UNLOCKED COLLECTION + ACHIEVEMENT PROGRESS */}
        <div className="mt-5 grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Section 5: Unlocked Collection */}
          <section
            data-testid="unlocked-collection-section"
            className="trc-panel-strong rounded-2xl p-4 sm:p-5"
          >
            <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#F5B731]">
              Section 5 · Unlocked Collection
            </div>
            <h2 className="trc-display mt-0.5 text-lg font-extrabold text-white">
              Your Studio Collection
            </h2>
            <div className="mt-3 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div className="rounded-xl border border-white/10 bg-[#08102A] p-3">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Outfits</div>
                <div className="trc-mono mt-1 text-xl font-black text-[#F5B731]">
                  {unlockedOutfitCount}/{STUDIO_OUTFITS.length}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#08102A] p-3">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Nameplates</div>
                <div className="trc-mono mt-1 text-xl font-black text-sky-300">
                  {unlockedNameplateCount}/{STUDIO_NAMEPLATES.length}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#08102A] p-3">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Hosts</div>
                <div className="trc-mono mt-1 text-xl font-black text-purple-300">
                  {STUDIO_HOSTS.length}/{STUDIO_HOSTS.length}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#08102A] p-3">
                <div className="text-[10px] uppercase tracking-wider text-slate-400">Badges</div>
                <div className="trc-mono mt-1 text-xl font-black text-emerald-300">
                  {achievements.unlockedIds.length}/{ACHIEVEMENTS.length}
                </div>
              </div>
            </div>
          </section>

          {/* Section 6: Achievement Progress */}
          <section
            data-testid="achievement-progress-section"
            className="trc-panel-strong rounded-2xl p-4 sm:p-5"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300">
                  Section 6 · Achievement Progress
                </div>
                <h2 className="trc-display mt-0.5 text-lg font-extrabold text-white">
                  Career Milestones
                </h2>
              </div>
              <Award className="w-5 h-5 text-[#F5B731]" aria-hidden="true" />
            </div>

            <div className="mt-3 grid grid-cols-2 sm:grid-cols-3 gap-2.5 text-xs">
              <div className="rounded-xl border border-white/10 bg-[#08102A] p-2.5">
                <div className="text-[10px] text-slate-400">Matches Completed</div>
                <div className="trc-mono mt-0.5 text-base font-extrabold text-white">
                  {stats.gamesPlayed}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#08102A] p-2.5">
                <div className="text-[10px] text-slate-400">Best Streak</div>
                <div className="trc-mono mt-0.5 text-base font-extrabold text-[#F5B731]">
                  {stats.bestStreak}x
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#08102A] p-2.5">
                <div className="text-[10px] text-slate-400">Accuracy</div>
                <div className="trc-mono mt-0.5 text-base font-extrabold text-emerald-300">
                  {accuracyPercent}%
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#08102A] p-2.5">
                <div className="text-[10px] text-slate-400">Daily Challenges</div>
                <div className="trc-mono mt-0.5 text-base font-extrabold text-sky-300">
                  {dailyProgress.completedDateKeys.length}
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#08102A] p-2.5">
                <div className="text-[10px] text-slate-400">Best Daily Streak</div>
                <div className="trc-mono mt-0.5 text-base font-extrabold text-purple-300">
                  {dailyProgress.bestStreak}d
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-[#08102A] p-2.5">
                <div className="text-[10px] text-slate-400">Unique Questions Seen</div>
                <div className="trc-mono mt-0.5 text-base font-extrabold text-white">
                  {seenQuestionCount.toLocaleString()}
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>

      <footer className="mt-6 text-center text-xs text-slate-400 py-1">
        MY QUIZ ARENA PROFILE · Cosmetics unlock automatically via gameplay, achievements, and TRC
        tournament honours
      </footer>
    </div>
  );
};
