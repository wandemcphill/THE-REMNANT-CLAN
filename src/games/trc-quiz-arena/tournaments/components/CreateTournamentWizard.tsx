import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  Coins,
  Eye,
  Gauge,
  Globe,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react';
import {
  AI_LEVEL_META,
  AI_LEVEL_ORDER,
  CATEGORY_LABEL_MAP,
  DIFFICULTY_META,
  QUIZ_CATEGORIES,
} from '../../data/categories';
import { COUNTRY_SUBTOPICS } from '../../data/countrySubtopics';
import {
  QUIZ_ARENA_SCORING,
  SUPPORTED_RESPONSE_DEADLINES,
} from '../../config/scoringConfig';
import { AraAvatarPicker } from '../../components/AraAvatarPicker';
import { TrcBrandLockup } from '../../components/TrcBrandLockup';
import { STUDIO_HOSTS, getStudioHost } from '../../engine/cosmetics';
import type {
  AiLevel,
  AvatarId,
  CompetitiveMode,
  Difficulty,
  HostId,
  QuizCategoryId,
} from '../../types';
import {
  estimateTournamentProgression,
  getEffectiveAdvancingPerMatch,
  MAX_TOURNAMENT_CAPACITY,
  MIN_TOURNAMENT_CAPACITY,
} from '../bracketEngine';
import {
  calculateEntryPaymentPreview,
  DEMO_ENTRY_DISCLAIMER,
  getPresetPrizeTiers,
  PLATFORM_COMMISSION_PERCENT,
  validatePrizeDistribution,
} from '../prizePool';
import {
  generateSixDigitRoomCode,
  isValidSixDigitRoomCode,
} from '../MockTournamentService';
import type {
  ArtworkThemeId,
  PrizeSplitPreset,
  PrizeSplitTier,
  TournamentAdvancingPerMatch,
  TournamentMatchFormat,
  TournamentSettings,
} from '../types';

interface CreateTournamentWizardProps {
  defaultHostName: string;
  defaultHostAvatarId: AvatarId;
  lockedCategory?: QuizCategoryId;
  onCreate: (params: {
    organizerName: string;
    organizerAvatarId: AvatarId;
    settings: TournamentSettings;
  }) => Promise<void>;
  onCancel: () => void;
}

const WIZARD_STEPS = [
  '1. Basics',
  '2. Game Mode',
  '3. Match Format',
  '4. Elimination',
  '5. Capacity',
  '6. Questions',
  '7. Schedule',
  '8. Visibility',
  '9. Room Lock',
  '10. Spectators',
  '11. Entry Pool',
  '12. Prizes',
] as const;

const ARTWORK_THEMES: Array<{
  id: ArtworkThemeId;
  label: string;
  accentHex: string;
}> = [
  { id: 'royal-gold', label: 'Royal Studio Gold', accentHex: '#F5B731' },
  { id: 'electric-cyan', label: 'Broadcast Cyan', accentHex: '#38BDF8' },
  { id: 'emerald-pitch', label: 'Emerald Pitch', accentHex: '#10B981' },
  { id: 'crimson-stage', label: 'Crimson Spotlight', accentHex: '#F97360' },
  { id: 'violet-prime', label: 'Prime Violet', accentHex: '#A855F7' },
];

const CAPACITY_PRESETS = [4, 8, 12, 16, 24, 36, 48, 60];

export const CreateTournamentWizard: React.FC<CreateTournamentWizardProps> = ({
  defaultHostName,
  defaultHostAvatarId,
  lockedCategory,
  onCreate,
  onCancel,
}) => {
  const [stepIndex, setStepIndex] = useState(0); // 0..11
  const hostName = defaultHostName || 'TRC Challenger';
  const [hostAvatarId, setHostAvatarId] = useState<AvatarId>(defaultHostAvatarId);

  const defaultStart = useMemo(
    () => new Date(Date.now() + 30 * 60_000).toISOString().slice(0, 16),
    []
  );
  const defaultDeadline = useMemo(
    () => new Date(Date.now() + 20 * 60_000).toISOString().slice(0, 16),
    []
  );

  const [settings, setSettings] = useState<TournamentSettings>({
    title: lockedCategory === 'english-language' ? 'IELTS Prep Quiz Tournament' : 'TRC Studio Champions Cup',
    description:
      lockedCategory === 'english-language'
        ? 'Live IELTS Prep Quiz tournament featuring English-language challenges across all three Arena modes.'
        : 'Live multi-round quiz elimination showdown hosted on TRC Quiz Arena.',
    category: lockedCategory ?? 'mixed',
    artworkTheme: 'royal-gold',
    officialHostId: 'chidi',
    competitiveMode: 'SPEED_CHALLENGE',
    matchFormat: 4,
    advancingPerMatch: 2,
    maxCapacity: 16,
    difficulty: 'standard',
    questionsPerMatch: 5,
    responseDeadlineSeconds: QUIZ_ARENA_SCORING.responseDeadlineSeconds,
    aiLevel: 'contender',
    launchMode: 'MANUAL',
    scheduledStartIso: new Date(defaultStart).toISOString(),
    registrationDeadlineIso: new Date(defaultDeadline).toISOString(),
    checkInWindowMinutes: 10,
    visibility: 'PUBLIC',
    isRoomLocked: false,
    roomCode: '048219',
    allowSpectators: true,
    allowSpectatorsWithoutCode: true,
    entryType: 'FREE',
    entryFeeCoins: 200,
    prizeDistribution: {
      preset: 'TOP_3',
      tiers: getPresetPrizeTiers('TOP_3'),
    },
  });

  const visibleCategories = lockedCategory
    ? QUIZ_CATEGORIES.filter((category) => category.id === lockedCategory)
    : QUIZ_CATEGORIES;
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const patchSettings = (patch: Partial<TournamentSettings>) => {
    setErrorMsg(null);
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (next.matchFormat === 2 || next.competitiveMode === 'ELADA_LADDER') {
        next.advancingPerMatch = 1;
      }
      return next;
    });
  };

  const progressionPlan = useMemo(
    () =>
      estimateTournamentProgression(
        settings.maxCapacity,
        settings.matchFormat,
        settings.advancingPerMatch,
        settings.competitiveMode
      ),
    [
      settings.maxCapacity,
      settings.matchFormat,
      settings.advancingPerMatch,
      settings.competitiveMode,
    ]
  );

  const prizeValidation = useMemo(
    () => validatePrizeDistribution(settings.prizeDistribution),
    [settings.prizeDistribution]
  );

  const paymentPreview = useMemo(
    () =>
      calculateEntryPaymentPreview({
        entryType: settings.entryType,
        entryFeeCoins: settings.entryFeeCoins,
        registeredCount: settings.maxCapacity,
        maxCapacity: settings.maxCapacity,
        prizeDistribution: settings.prizeDistribution,
      }),
    [
      settings.entryType,
      settings.entryFeeCoins,
      settings.maxCapacity,
      settings.prizeDistribution,
    ]
  );

  const validateCurrentStep = (): string | null => {
    if (stepIndex === 0) {
      if (settings.title.trim().length < 3) {
        return 'Tournament name must be at least 3 characters.';
      }
      if (hostName.trim().length < 2) {
        return 'Enter your organizer display name.';
      }
    }
    if (stepIndex === 4) {
      if (
        settings.maxCapacity < MIN_TOURNAMENT_CAPACITY ||
        settings.maxCapacity > MAX_TOURNAMENT_CAPACITY
      ) {
        return `Capacity must be between ${MIN_TOURNAMENT_CAPACITY} and ${MAX_TOURNAMENT_CAPACITY} competitors.`;
      }
      if (!progressionPlan.valid) {
        return progressionPlan.validationError ?? 'Invalid tournament size.';
      }
    }
    if (stepIndex === 8 && settings.isRoomLocked) {
      if (!settings.roomCode || !isValidSixDigitRoomCode(settings.roomCode)) {
        return 'Locked rooms require an exact 6-digit numeric access code (0–9, leading zeros allowed).';
      }
    }
    if (stepIndex === 11 && !prizeValidation.valid) {
      return prizeValidation.error ?? 'Prize shares must equal 100%.';
    }
    return null;
  };

  const handleNext = () => {
    const err = validateCurrentStep();
    if (err) {
      setErrorMsg(err);
      return;
    }
    setErrorMsg(null);
    setStepIndex((s) => Math.min(WIZARD_STEPS.length - 1, s + 1));
  };

  const handlePrev = () => {
    setErrorMsg(null);
    setStepIndex((s) => Math.max(0, s - 1));
  };

  const handlePresetPrize = (preset: PrizeSplitPreset) => {
    patchSettings({
      prizeDistribution: {
        preset,
        tiers: getPresetPrizeTiers(preset),
      },
    });
  };

  const handleCustomTierPercent = (idx: number, raw: string) => {
    const val = Math.max(0, Math.min(100, Number(raw) || 0));
    const nextTiers: PrizeSplitTier[] = settings.prizeDistribution.tiers.map(
      (tier, i) => (i === idx ? { ...tier, percentage: val } : tier)
    );
    patchSettings({
      prizeDistribution: {
        preset: 'CUSTOM',
        tiers: nextTiers,
      },
    });
  };

  const handleSubmitFinal = async () => {
    if (settings.title.trim().length < 3) {
      setStepIndex(0);
      setErrorMsg('Tournament name must be at least 3 characters.');
      return;
    }
    if (!progressionPlan.valid) {
      setStepIndex(4);
      setErrorMsg(progressionPlan.validationError ?? 'Invalid tournament size.');
      return;
    }
    if (
      settings.isRoomLocked &&
      (!settings.roomCode || !isValidSixDigitRoomCode(settings.roomCode))
    ) {
      setStepIndex(8);
      setErrorMsg('Locked rooms require an exact 6-digit numeric access code.');
      return;
    }
    if (!prizeValidation.valid) {
      setStepIndex(11);
      setErrorMsg(prizeValidation.error ?? 'Prize shares must total exactly 100%.');
      return;
    }

    setSubmitting(true);
    setErrorMsg(null);
    try {
      await onCreate({
        organizerName: hostName.trim() || 'You',
        organizerAvatarId: hostAvatarId,
        settings: {
          ...settings,
          advancingPerMatch: getEffectiveAdvancingPerMatch(
            settings.matchFormat,
            settings.advancingPerMatch
          ),
          roomCode: settings.isRoomLocked ? settings.roomCode : null,
        },
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to create tournament.'
      );
      setSubmitting(false);
    }
  };

  return (
    <div
      data-testid="create-tournament-wizard"
      className="relative z-10 mx-auto flex min-h-[100dvh] w-full max-w-5xl flex-col justify-between px-4 py-4 sm:px-6 sm:py-5"
    >
      <div>
        <header className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              data-testid="wizard-cancel-btn"
              onClick={onCancel}
              className="trc-btn-ghost inline-flex items-center gap-1.5 min-h-[40px] rounded-xl px-3 text-xs sm:text-sm font-semibold text-slate-200 cursor-pointer whitespace-nowrap"
            >
              <ArrowLeft className="w-4 h-4 text-sky-300" aria-hidden="true" />
              <span>Tournaments</span>
            </button>
            <div className="hidden sm:block">
              <TrcBrandLockup compact />
            </div>
          </div>
          <span className="trc-mono text-xs font-bold text-[#FDE68A] whitespace-nowrap">
            Step {stepIndex + 1} / {WIZARD_STEPS.length}
          </span>
        </header>

        {/* Interactive 12-Step Progress Strip */}
        <nav
          aria-label="Tournament creation steps"
          className="mt-4 flex gap-1.5 overflow-x-auto pb-1.5"
        >
          {WIZARD_STEPS.map((label, idx) => {
            const active = idx === stepIndex;
            const done = idx < stepIndex;
            return (
              <button
                key={label}
                type="button"
                data-testid={`wizard-step-tab-${idx + 1}`}
                onClick={() => {
                  setErrorMsg(null);
                  setStepIndex(idx);
                }}
                className={`min-h-[34px] rounded-lg border px-2.5 text-[11px] font-bold cursor-pointer whitespace-nowrap shrink-0 transition-colors ${
                  active
                    ? 'border-[#F5B731] bg-[#281F0D] text-[#FDE68A]'
                    : done
                      ? 'border-emerald-500/50 bg-[#0B2622] text-emerald-300'
                      : 'border-slate-700/70 bg-[#0A122E] text-slate-400 hover:text-slate-200'
                }`}
              >
                {label}
              </button>
            );
          })}
        </nav>

        {/* Main Step Body */}
        <main className="mt-3 trc-panel-strong rounded-2xl p-5 sm:p-6 trc-panel-enter">
          {/* STEP 1: BASIC DETAILS */}
          {stepIndex === 0 && (
            <div className="flex flex-col gap-4">
              <div>
                <h1 className="trc-display text-xl sm:text-2xl font-extrabold text-white">
                  1. Basic Tournament Details
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-slate-300">
                  Name your event, choose its visual banner accent, and set your organizer identity and Ara 3D avatar.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label
                    htmlFor="wiz-title"
                    className="block text-xs font-bold uppercase tracking-wider text-slate-200 mb-1.5"
                  >
                    Tournament Name
                  </label>
                  <input
                    id="wiz-title"
                    data-testid="wiz-title-input"
                    type="text"
                    maxLength={60}
                    value={settings.title}
                    onChange={(e) => patchSettings({ title: e.target.value })}
                    placeholder="e.g. Lagos Friday Night Champions"
                    className="w-full min-h-[44px] rounded-xl border border-slate-700 bg-[#080F26] px-3.5 text-sm text-white focus:border-[#38BDF8] focus:outline-none"
                  />
                </div>

                <div>
                  <div className="block text-xs font-bold uppercase tracking-wider text-slate-200 mb-1.5">
                    Organizer TRC Account Name
                  </div>
                  <div
                    data-testid="wiz-host-account-badge"
                    className="flex min-h-[44px] items-center justify-between rounded-xl border border-emerald-400/45 bg-[#09201D]/90 px-3.5 text-sm font-bold text-white"
                  >
                    <span>{hostName}</span>
                    <span className="text-[10px] font-extrabold uppercase tracking-wider text-emerald-300">
                      TRC Account
                    </span>
                  </div>
                </div>
              </div>

              <div>
                <label
                  htmlFor="wiz-desc"
                  className="block text-xs font-bold uppercase tracking-wider text-slate-200 mb-1.5"
                >
                  Short Description
                </label>
                <textarea
                  id="wiz-desc"
                  rows={2}
                  maxLength={200}
                  value={settings.description}
                  onChange={(e) => patchSettings({ description: e.target.value })}
                  className="w-full rounded-xl border border-slate-700 bg-[#080F26] p-3 text-sm text-white focus:border-[#38BDF8] focus:outline-none"
                />
              </div>

              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-200 mb-2">
                  Banner Artwork Theme
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                  {ARTWORK_THEMES.map((theme) => {
                    const active = settings.artworkTheme === theme.id;
                    return (
                      <button
                        key={theme.id}
                        type="button"
                        onClick={() => patchSettings({ artworkTheme: theme.id })}
                        style={
                          active
                            ? { borderColor: theme.accentHex }
                            : undefined
                        }
                        className={`min-h-[44px] rounded-xl border px-3 py-2 text-left text-xs font-semibold cursor-pointer ${
                          active
                            ? 'bg-[#13214B] text-white'
                            : 'border-slate-700/70 bg-[#080F26] text-slate-300'
                        }`}
                      >
                        <span
                          className="inline-block h-2 w-6 rounded-full mb-1"
                          style={{ backgroundColor: theme.accentHex }}
                        />
                        <div className="truncate">{theme.label}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-200">
                    Official Tournament Host (Locked for All Contestants &amp; Spectators)
                  </div>
                  <span className="text-[11px] font-semibold text-sky-300">
                    {getStudioHost(settings.officialHostId).name} · {getStudioHost(settings.officialHostId).archetype}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {STUDIO_HOSTS.map((host) => {
                    const active = (settings.officialHostId ?? 'chidi') === host.id;
                    return (
                      <button
                        key={host.id}
                        type="button"
                        data-testid={`wiz-host-${host.id}`}
                        onClick={() => patchSettings({ officialHostId: host.id as HostId })}
                        style={active ? { borderColor: host.accentHex } : undefined}
                        className={`rounded-xl border-2 p-3 text-left cursor-pointer transition-all ${
                          active
                            ? 'bg-[#122048] text-white'
                            : 'border-slate-700/70 bg-[#080F26] text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="trc-display text-sm font-extrabold text-white">
                            {host.name}
                          </span>
                          {active && <Check className="w-4 h-4 text-emerald-400" aria-hidden="true" />}
                        </div>
                        <div
                          className="text-[11px] font-bold mt-0.5"
                          style={{ color: host.accentHex }}
                        >
                          {host.archetype}
                        </div>
                        <div className="mt-1 text-[11px] text-slate-400 line-clamp-2">
                          {host.personalityTag}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <AraAvatarPicker
                selectedAvatarId={hostAvatarId}
                onSelectAvatar={setHostAvatarId}
                compact
                label="Organizer Ara 3D Avatar"
              />
            </div>
          )}

          {/* STEP 2: COMPETITIVE GAME MODE (DIMENSION A) */}
          {stepIndex === 1 && (
            <div className="flex flex-col gap-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-sky-300">
                  Configuration Dimension A · Independent of Match Size
                </div>
                <h1 className="trc-display mt-0.5 text-xl sm:text-2xl font-extrabold text-white">
                  2. Select Competitive Game Mode
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-slate-300">
                  Every match inside this tournament runs on the official TRC engine for your chosen mode. Scoring rules lock permanently once the tournament starts.
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {(
                  [
                    {
                      id: 'SPEED_CHALLENGE' as CompetitiveMode,
                      title: 'SPEED CHALLENGE',
                      subtitle: 'Simultaneous Speed Race · No Skip',
                      accent: '#F5B731',
                      icon: Gauge,
                      rules: [
                        'Everyone gets the same question. Answer correctly and quickly to earn the highest points. Every second matters.',
                        `Shared count-up timer (${settings.responseDeadlineSeconds ?? QUIZ_ARENA_SCORING.responseDeadlineSeconds}s limit): +${QUIZ_ARENA_SCORING.correctAnswerBasePoints} pts in 0–${QUIZ_ARENA_SCORING.fullPointsWindowSeconds}s, then −${QUIZ_ARENA_SCORING.pointsDecayPerSecond} pts/sec (min 0).`,
                        `Wrong answer: −${QUIZ_ARENA_SCORING.wrongAnswerPenalty} points (negative scores allowed). Timeout = 0.`,
                        'No Skip option — independent answers revealed together once everyone locks or time expires.',
                      ],
                    },
                    {
                      id: 'RISK_REWARD' as CompetitiveMode,
                      title: 'Risk & Reward',
                      subtitle: 'Simultaneous Answer or Safe Skip',
                      accent: '#38BDF8',
                      icon: ShieldCheck,
                      rules: [
                        'All contestants receive the same question simultaneously with the shared count-up response stopwatch.',
                        `Same universal speed scoring (+${QUIZ_ARENA_SCORING.correctAnswerBasePoints} pts in 0–${QUIZ_ARENA_SCORING.fullPointsWindowSeconds}s, −${QUIZ_ARENA_SCORING.pointsDecayPerSecond}/s after). Timeout = 0.`,
                        `Wrong answer: −${QUIZ_ARENA_SCORING.wrongAnswerPenalty} points (negative scores allowed).`,
                        'Skip Question: 0 points gained and 0 penalty — protect your lead.',
                      ],
                    },
                    {
                      id: 'ELADA_LADDER' as CompetitiveMode,
                      title: 'Elada Match — Ladder Match',
                      subtitle: '12-Rung Briefcase Climb · Winner Only',
                      accent: '#10B981',
                      icon: Trophy,
                      rules: [
                        '3-stage vertical ladder climb (0–12 rungs) toward the single suspended TRC Championship Briefcase.',
                        'Stage 1 (N×7 tiles, Skip allowed) → Stage 2 (N×5 rival challenge tiles, No Skip) → Stage 3 (Simultaneous Sudden Death, No Skip).',
                        'Tracks both Ladder Position (0–12) and Universal Speed Match Points (+200 max / −150 wrong) across every stage.',
                        'First contestant to reach Rung 12 claims the Briefcase immediately — winner-only advancement (2, 3, 4, or 6 per heat).',
                      ],
                    },
                  ] as const
                ).map((m) => {
                  const active = settings.competitiveMode === m.id;
                  const Icon = m.icon;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      data-testid={`wiz-mode-${m.id}`}
                      onClick={() => patchSettings({ competitiveMode: m.id })}
                      style={
                        active
                          ? {
                              borderColor: m.accent,
                              background: `linear-gradient(155deg, ${m.accent}22 0%, rgba(10,16,40,0.98) 80%)`,
                            }
                          : undefined
                      }
                      className={`rounded-2xl border-2 p-4 sm:p-5 text-left cursor-pointer transition-all ${
                        active
                          ? 'text-white'
                          : 'border-slate-700/70 bg-[#09112A] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Icon
                            className="w-5 h-5"
                            style={{ color: m.accent }}
                            aria-hidden="true"
                          />
                          <span className="trc-display text-lg font-extrabold text-white">
                            {m.title}
                          </span>
                        </div>
                        {active && (
                          <Check className="w-5 h-5 text-emerald-400" aria-hidden="true" />
                        )}
                      </div>
                      <div
                        className="mt-0.5 text-xs font-semibold"
                        style={{ color: m.accent }}
                      >
                        {m.subtitle}
                      </div>
                      <ul className="mt-3 space-y-1.5 text-xs text-slate-200 list-disc pl-4">
                        {m.rules.map((r) => (
                          <li key={r}>{r}</li>
                        ))}
                      </ul>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 3: MATCH FORMAT (DIMENSION B) */}
          {stepIndex === 2 && (
            <div className="flex flex-col gap-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-[#F5B731]">
                  Configuration Dimension B · Contestants Per Individual Match
                </div>
                <h1 className="trc-display mt-0.5 text-xl sm:text-2xl font-extrabold text-white">
                  3. Select Match Format (Table / Heat Size)
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-slate-300">
                  This sets how many contestants face each other inside <strong>each individual match</strong> — it is separate from total tournament capacity (up to 60 players in Step 5).
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {(
                  [
                    {
                      format: 2 as TournamentMatchFormat,
                      title: '1v1 Match',
                      desc: 'Classic head-to-head knockout duel. Winner advances, loser eliminated.',
                    },
                    {
                      format: 3 as TournamentMatchFormat,
                      title: '3-Player Heats',
                      desc: 'Three podiums per studio match. Top 1 or Top 2 advance.',
                    },
                    {
                      format: 4 as TournamentMatchFormat,
                      title: '4-Player Heats',
                      desc: 'Classic studio quartet per match. Top 1 or Top 2 advance.',
                    },
                    {
                      format: 6 as TournamentMatchFormat,
                      title: '6-Player Heats',
                      desc: 'High-energy 6-podium arena heat built for large 36–60 player fields.',
                    },
                  ] as const
                ).map((item) => {
                  const active = settings.matchFormat === item.format;
                  return (
                    <button
                      key={item.format}
                      type="button"
                      data-testid={`wiz-format-${item.format}`}
                      onClick={() => patchSettings({ matchFormat: item.format })}
                      className={`rounded-2xl border-2 p-4 text-left cursor-pointer flex flex-col justify-between gap-3 ${
                        active
                          ? 'border-[#38BDF8] bg-[#122658] text-white'
                          : 'border-slate-700/70 bg-[#09112A] text-slate-300 hover:border-slate-500'
                      }`}
                    >
                      <div>
                        <div className="trc-display text-base font-extrabold text-white">
                          {item.title}
                        </div>
                        <p className="mt-1 text-xs text-slate-300 leading-relaxed">
                          {item.desc}
                        </p>
                      </div>

                      {/* Visual Podium Seat Illustration */}
                      <div className="pt-2 border-t border-white/10">
                        <div className="text-[10px] uppercase tracking-wider text-slate-400 mb-1.5">
                          {item.format} Podiums / Match
                        </div>
                        <div className="flex items-center gap-1.5">
                          {Array.from({ length: item.format }).map((_, i) => (
                            <span
                              key={i}
                              className={`h-6 flex-1 rounded-md border flex items-center justify-center trc-mono text-[10px] font-bold ${
                                active
                                  ? 'border-sky-300/70 bg-sky-400/20 text-sky-200'
                                  : 'border-slate-700 bg-slate-900 text-slate-400'
                              }`}
                            >
                              P{i + 1}
                            </span>
                          ))}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* STEP 4: ELIMINATION RULES (DIMENSION C) */}
          {stepIndex === 3 && (
            <div className="flex flex-col gap-4">
              <div>
                <div className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-300">
                  Configuration Dimension C · Elimination Progression
                </div>
                <h1 className="trc-display mt-0.5 text-xl sm:text-2xl font-extrabold text-white">
                  4. Elimination &amp; Advancement Rules
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-slate-300">
                  Players are ranked by actual match scores (including negative scores). Ties at the advancement cutoff trigger a Sudden-Death quiz question.
                </p>
              </div>

              {settings.competitiveMode === 'ELADA_LADDER' ? (
                <div
                  data-testid="wiz-elada-winner-only-banner"
                  className="rounded-2xl border border-emerald-500/50 bg-[#0B2624] p-4 text-sm text-emerald-100"
                >
                  <strong>Elada Match — Winner-Only Briefcase Advancement:</strong> Because a single TRC Championship Briefcase is claimed at Rung 12, only the briefcase winner (Top 1) advances from each {settings.matchFormat}-player heat. Non-divisible brackets use automatic fair byes so heats always remain 2, 3, 4, or 6 contestants.
                </div>
              ) : settings.matchFormat === 2 ? (
                <div className="rounded-2xl border border-emerald-500/50 bg-[#0B2624] p-4 text-sm text-emerald-100">
                  <strong>1v1 Knockout Progression:</strong> Winner advances from every head-to-head match; loser is eliminated. Non-power-of-two fields receive automatic fair Round 1 byes.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {([1, 2] as TournamentAdvancingPerMatch[]).map((slots) => {
                    const active = settings.advancingPerMatch === slots;
                    return (
                      <button
                        key={slots}
                        type="button"
                        data-testid={`wiz-advancing-${slots}`}
                        onClick={() => patchSettings({ advancingPerMatch: slots })}
                        className={`rounded-2xl border-2 p-4 text-left cursor-pointer ${
                          active
                            ? 'border-[#F5B731] bg-[#281F0E] text-white'
                            : 'border-slate-700/70 bg-[#09112A] text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <div className="trc-display text-base font-extrabold text-white">
                          Top {slots} {slots === 1 ? 'Winner Advances' : 'Contestants Advance'}
                        </div>
                        <p className="mt-1 text-xs text-slate-300">
                          Out of each {settings.matchFormat}-player heat, the top {slots}{' '}
                          {slots === 1 ? 'scorer advances' : 'scorers advance'} to the next round. Remaining contestants are eliminated.
                        </p>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Live Illustrative Bracket Preview */}
              <div className="rounded-2xl border border-slate-700/70 bg-[#080F26] p-4">
                <div className="flex items-center justify-between gap-2 text-xs font-bold uppercase tracking-wider text-sky-300">
                  <span>
                    Live Bracket Progression Preview ({settings.maxCapacity} Entrants)
                  </span>
                  <span className="trc-mono text-[#FDE68A]">
                    {progressionPlan.totalRounds} Rounds → 1 Champion
                  </span>
                </div>
                <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                  {progressionPlan.rounds.map((r) => (
                    <div
                      key={r.roundNumber}
                      className="rounded-xl border border-slate-800 bg-[#0C1534] p-3 text-xs"
                    >
                      <div className="font-bold text-white">{r.name}</div>
                      <div className="mt-1 trc-mono text-slate-300">
                        {r.entrantsIn} players → {r.matchCount}{' '}
                        {r.matchCount === 1 ? 'match' : 'heats'}
                      </div>
                      <div className="mt-0.5 text-[11px] text-emerald-300">
                        {r.entrantsOut} advance
                        {r.byeCount > 0 ? ` (incl. ${r.byeCount} fair bye${r.byeCount > 1 ? 's' : ''})` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* STEP 5: TOURNAMENT SIZE (2..60) */}
          {stepIndex === 4 && (
            <div className="flex flex-col gap-4">
              <div>
                <h1 className="trc-display text-xl sm:text-2xl font-extrabold text-white">
                  5. Tournament Capacity (2 to 60 Competitors)
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-slate-300">
                  Set total registered competitors allowed in this tournament (maximum 60). Smaller final heats and fair byes are automatically managed.
                </p>
              </div>

              <div className="rounded-2xl border border-slate-700/70 bg-[#080F26] p-4">
                <div className="flex items-center justify-between gap-3">
                  <label
                    htmlFor="wiz-capacity-range"
                    className="text-xs font-bold uppercase tracking-wider text-slate-300"
                  >
                    Maximum Registered Competitors
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      data-testid="wiz-capacity-input"
                      min={MIN_TOURNAMENT_CAPACITY}
                      max={MAX_TOURNAMENT_CAPACITY}
                      value={settings.maxCapacity}
                      onChange={(e) => {
                        const n = Math.max(
                          MIN_TOURNAMENT_CAPACITY,
                          Math.min(MAX_TOURNAMENT_CAPACITY, Number(e.target.value) || 2)
                        );
                        patchSettings({ maxCapacity: n });
                      }}
                      className="trc-mono w-20 rounded-lg border border-sky-400/70 bg-[#0D1A42] px-2.5 py-1.5 text-center text-base font-extrabold text-white"
                    />
                    <span className="text-xs text-slate-400">/ 60 max</span>
                  </div>
                </div>

                <input
                  id="wiz-capacity-range"
                  type="range"
                  min={MIN_TOURNAMENT_CAPACITY}
                  max={MAX_TOURNAMENT_CAPACITY}
                  value={settings.maxCapacity}
                  onChange={(e) =>
                    patchSettings({ maxCapacity: Number(e.target.value) })
                  }
                  className="mt-3 w-full accent-[#F5B731] cursor-pointer"
                />

                <div className="mt-3 flex flex-wrap gap-2">
                  {CAPACITY_PRESETS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      data-testid={`wiz-capacity-preset-${n}`}
                      onClick={() => patchSettings({ maxCapacity: n })}
                      className={`min-h-[36px] rounded-lg border px-3 trc-mono text-xs font-bold cursor-pointer ${
                        settings.maxCapacity === n
                          ? 'border-[#F5B731] bg-[#281F0D] text-[#FDE68A]'
                          : 'border-slate-700 bg-[#0B1330] text-slate-300'
                      }`}
                    >
                      {n} Players
                    </button>
                  ))}
                </div>
              </div>

              {progressionPlan.valid && (
                <div className="rounded-xl border border-emerald-500/40 bg-[#0A2524] px-4 py-3 text-xs text-emerald-200">
                  <strong>Bracket Feasibility Confirmed:</strong> {settings.maxCapacity}{' '}
                  competitors in {settings.matchFormat === 2 ? '1v1' : `${settings.matchFormat}-player`} format →{' '}
                  <strong>{progressionPlan.totalRounds} elimination rounds</strong> ({progressionPlan.rounds.map((r) => `${r.name}: ${r.matchCount}m`).join(' → ')}).
                </div>
              )}
            </div>
          )}

          {/* STEP 6: QUESTION SETTINGS */}
          {stepIndex === 5 && (
            <div className="flex flex-col gap-4">
              <div>
                <h1 className="trc-display text-xl sm:text-2xl font-extrabold text-white">
                  6. Official Question Bank Settings
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-slate-300">
                  Choose the trivia topic, difficulty tier, and questions per match. For fair play, organizers cannot inspect or edit official answers.
                </p>
              </div>

              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-200 mb-2">
                  {lockedCategory ? 'IELTS Prep Quiz Question Pool' : `Trivia Category (${QUIZ_CATEGORIES.length} Topics Available)`}
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2">
                  {visibleCategories.map((cat) => {
                    const active = settings.category === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        data-testid={`wiz-category-${cat.id}`}
                        onClick={() =>
                          patchSettings({
                            category: cat.id as QuizCategoryId,
                            countrySubtopic:
                              cat.id === 'countries' ? settings.countrySubtopic : undefined,
                          })
                        }
                        style={
                          active ? { borderColor: cat.accentHex } : undefined
                        }
                        className={`min-h-[44px] rounded-xl border px-2.5 py-2 text-left text-xs font-bold cursor-pointer ${
                          active
                            ? 'bg-[#13295E] text-white'
                            : 'border-slate-700/70 bg-[#080F26] text-slate-300 hover:border-slate-500'
                        }`}
                      >
                        <span
                          className="inline-block h-2 w-2 rounded-sm mr-1.5"
                          style={{ backgroundColor: cat.accentHex }}
                        />
                        {cat.shortLabel}
                      </button>
                    );
                  })}
                </div>

                {settings.category === 'countries' && (
                  <div className="mt-3 rounded-xl border border-emerald-400/45 bg-[#09201D]/90 p-3">
                    <label
                      htmlFor="wiz-country-subtopic"
                      className="block text-[11px] font-bold uppercase tracking-wider text-emerald-300 mb-1.5"
                    >
                      Optional Countries &amp; World Subtopic (Locked Once Started)
                    </label>
                    <select
                      id="wiz-country-subtopic"
                      data-testid="wiz-country-subtopic-select"
                      value={settings.countrySubtopic ?? ''}
                      onChange={(e) =>
                        patchSettings({
                          countrySubtopic: e.target.value || undefined,
                        })
                      }
                      className="min-h-[40px] w-full rounded-lg border border-emerald-500/45 bg-[#07141C] px-3 text-xs font-semibold text-white"
                    >
                      <option value="">All 16 Subtopics (Full 195-Country Mix)</option>
                      {COUNTRY_SUBTOPICS.map((sub) => (
                        <option key={sub.id} value={sub.id}>
                          {sub.label}
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-200 mb-2">
                    Difficulty Tier
                  </div>
                  <div className="flex flex-col gap-2">
                    {(['easy', 'standard', 'challenge'] as Difficulty[]).map(
                      (diff) => (
                        <button
                          key={diff}
                          type="button"
                          onClick={() => patchSettings({ difficulty: diff })}
                          className={`min-h-[42px] rounded-xl border px-3 text-left text-xs font-bold cursor-pointer ${
                            settings.difficulty === diff
                              ? 'border-[#F5B731] bg-[#281F0E] text-white'
                              : 'border-slate-700/70 bg-[#080F26] text-slate-300'
                          }`}
                        >
                          {DIFFICULTY_META[diff].label}
                        </button>
                      )
                    )}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-200 mb-2">
                    Questions Per Match
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[5, 7, 10, 12, 15].map((qCount) => (
                      <button
                        key={qCount}
                        type="button"
                        onClick={() => patchSettings({ questionsPerMatch: qCount })}
                        className={`min-h-[42px] rounded-xl border trc-mono text-xs font-bold cursor-pointer ${
                          settings.questionsPerMatch === qCount
                            ? 'border-[#38BDF8] bg-[#142C66] text-white'
                            : 'border-slate-700/70 bg-[#080F26] text-slate-300'
                        }`}
                      >
                        {qCount} Qs
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-xs font-bold uppercase tracking-wider text-slate-200 mb-2">
                    Response Deadline (All Modes)
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    {SUPPORTED_RESPONSE_DEADLINES.map((sec) => {
                      const active =
                        (settings.responseDeadlineSeconds ??
                          QUIZ_ARENA_SCORING.responseDeadlineSeconds) === sec;
                      return (
                        <button
                          key={sec}
                          type="button"
                          data-testid={`wiz-deadline-${sec}`}
                          onClick={() => patchSettings({ responseDeadlineSeconds: sec })}
                          className={`min-h-[42px] rounded-xl border trc-mono text-xs font-bold cursor-pointer ${
                            active
                              ? 'border-emerald-400 bg-[#0B2A26] text-emerald-200'
                              : 'border-slate-700/70 bg-[#080F26] text-slate-300'
                          }`}
                        >
                          {sec}s{sec === 30 ? ' (Default)' : ''}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div>
                <div className="text-xs font-bold uppercase tracking-wider text-slate-200 mb-2">
                  Demo AI Competitor Skill
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {AI_LEVEL_ORDER.map((lvl) => (
                    <button
                      key={lvl}
                      type="button"
                      onClick={() => patchSettings({ aiLevel: lvl as AiLevel })}
                      className={`min-h-[42px] rounded-xl border px-2.5 text-xs font-bold cursor-pointer ${
                        settings.aiLevel === lvl
                          ? 'border-sky-400 bg-[#142C66] text-white'
                          : 'border-slate-700/70 bg-[#080F26] text-slate-300'
                      }`}
                    >
                      {AI_LEVEL_META[lvl].shortLabel}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* STEP 7: SCHEDULE */}
          {stepIndex === 6 && (
            <div className="flex flex-col gap-4">
              <div>
                <h1 className="trc-display text-xl sm:text-2xl font-extrabold text-white">
                  7. Schedule &amp; Check-In Window
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-slate-300">
                  Choose whether to launch manually when your lobby is ready or display a scheduled broadcast countdown.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => patchSettings({ launchMode: 'MANUAL' })}
                  className={`rounded-2xl border-2 p-4 text-left cursor-pointer ${
                    settings.launchMode === 'MANUAL'
                      ? 'border-[#F5B731] bg-[#281F0E] text-white'
                      : 'border-slate-700/70 bg-[#080F26] text-slate-300'
                  }`}
                >
                  <div className="trc-display text-base font-bold text-white">
                    Manual Organizer Launch
                  </div>
                  <p className="mt-1 text-xs text-slate-300">
                    Start the tournament directly from your Tournament Lobby as soon as at least 2 competitors are ready.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => patchSettings({ launchMode: 'SCHEDULED' })}
                  className={`rounded-2xl border-2 p-4 text-left cursor-pointer ${
                    settings.launchMode === 'SCHEDULED'
                      ? 'border-[#38BDF8] bg-[#13295E] text-white'
                      : 'border-slate-700/70 bg-[#080F26] text-slate-300'
                  }`}
                >
                  <div className="trc-display text-base font-bold text-white">
                    Scheduled Start Time
                  </div>
                  <p className="mt-1 text-xs text-slate-300">
                    Publish a target start time and registration cutoff on Discover cards.
                  </p>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-1">
                    Scheduled Start
                  </label>
                  <input
                    type="datetime-local"
                    value={settings.scheduledStartIso.slice(0, 16)}
                    onChange={(e) =>
                      patchSettings({
                        scheduledStartIso: new Date(e.target.value).toISOString(),
                      })
                    }
                    className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-[#080F26] px-3 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-1">
                    Registration Cutoff
                  </label>
                  <input
                    type="datetime-local"
                    value={settings.registrationDeadlineIso.slice(0, 16)}
                    onChange={(e) =>
                      patchSettings({
                        registrationDeadlineIso: new Date(
                          e.target.value
                        ).toISOString(),
                      })
                    }
                    className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-[#080F26] px-3 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-slate-200 mb-1">
                    Check-In Window
                  </label>
                  <select
                    value={settings.checkInWindowMinutes}
                    onChange={(e) =>
                      patchSettings({
                        checkInWindowMinutes: Number(e.target.value),
                      })
                    }
                    className="w-full min-h-[42px] rounded-xl border border-slate-700 bg-[#080F26] px-3 text-xs text-white"
                  >
                    <option value={5}>5 minutes before start</option>
                    <option value={10}>10 minutes before start</option>
                    <option value={15}>15 minutes before start</option>
                    <option value={30}>30 minutes before start</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-300">
                <Calendar className="w-4 h-4 text-sky-300" aria-hidden="true" />
                <span>
                  Expected tournament duration: <strong>{progressionPlan.totalRounds} rounds</strong> · {settings.questionsPerMatch} questions per match.
                </span>
              </div>
            </div>
          )}

          {/* STEP 8: ROOM VISIBILITY */}
          {stepIndex === 7 && (
            <div className="flex flex-col gap-4">
              <div>
                <h1 className="trc-display text-xl sm:text-2xl font-extrabold text-white">
                  8. Room Visibility
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-slate-300">
                  Decide whether your tournament appears in the public Discover directory or remains unlisted for invite-link guests only.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <button
                  type="button"
                  data-testid="wiz-visibility-PUBLIC"
                  onClick={() => patchSettings({ visibility: 'PUBLIC' })}
                  className={`rounded-2xl border-2 p-4 text-left cursor-pointer ${
                    settings.visibility === 'PUBLIC'
                      ? 'border-emerald-400 bg-[#0B2A26] text-white'
                      : 'border-slate-700/70 bg-[#080F26] text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Globe className="w-5 h-5 text-emerald-300" aria-hidden="true" />
                    <span className="trc-display text-base font-extrabold text-white">
                      Public (Discoverable)
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
                    Listed in the Discover Tournaments hub. You can still lock contestant entry with a 6-digit code in Step 9!
                  </p>
                </button>

                <button
                  type="button"
                  data-testid="wiz-visibility-PRIVATE"
                  onClick={() => patchSettings({ visibility: 'PRIVATE' })}
                  className={`rounded-2xl border-2 p-4 text-left cursor-pointer ${
                    settings.visibility === 'PRIVATE'
                      ? 'border-[#A855F7] bg-[#21133C] text-white'
                      : 'border-slate-700/70 bg-[#080F26] text-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Lock className="w-5 h-5 text-purple-300" aria-hidden="true" />
                    <span className="trc-display text-base font-extrabold text-white">
                      Private (Unlisted)
                    </span>
                  </div>
                  <p className="mt-1.5 text-xs text-slate-300 leading-relaxed">
                    Hidden from public discovery. Accessible only via your organizer invite link (and a separate shareable spectator link if enabled).
                  </p>
                </button>
              </div>
            </div>
          )}

          {/* STEP 9: LOCK CONTESTANT ROOM (6-DIGIT CODE) */}
          {stepIndex === 8 && (
            <div className="flex flex-col gap-4">
              <div>
                <h1 className="trc-display text-xl sm:text-2xl font-extrabold text-white">
                  9. Lock Contestant Room (Optional 6-Digit Code)
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-slate-300">
                  Public tournaments can be locked at the same time — visible in Discover, while requiring your 6-digit numeric access code to join as a competitor.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  data-testid="wiz-lock-open"
                  onClick={() => patchSettings({ isRoomLocked: false })}
                  className={`rounded-2xl border-2 p-4 text-left cursor-pointer ${
                    !settings.isRoomLocked
                      ? 'border-emerald-400 bg-[#0B2A26] text-white'
                      : 'border-slate-700/70 bg-[#080F26] text-slate-300'
                  }`}
                >
                  <div className="trc-display text-base font-extrabold text-white">
                    Open Contestant Registration
                  </div>
                  <p className="mt-1 text-xs text-slate-300">
                    Any eligible player can claim an open seat until capacity is reached.
                  </p>
                </button>

                <button
                  type="button"
                  data-testid="wiz-lock-locked"
                  onClick={() =>
                    patchSettings({
                      isRoomLocked: true,
                      roomCode: settings.roomCode ?? generateSixDigitRoomCode(),
                    })
                  }
                  className={`rounded-2xl border-2 p-4 text-left cursor-pointer ${
                    settings.isRoomLocked
                      ? 'border-[#F5B731] bg-[#281F0E] text-white'
                      : 'border-slate-700/70 bg-[#080F26] text-slate-300'
                  }`}
                >
                  <div className="trc-display text-base font-extrabold text-white">
                    Lock Room with 6-Digit Code
                  </div>
                  <p className="mt-1 text-xs text-slate-300">
                    Contestants must enter an exact 6-digit code. Never shown on public listing cards.
                  </p>
                </button>
              </div>

              {settings.isRoomLocked && (
                <div className="rounded-2xl border border-[#F5B731]/60 bg-[#080F26] p-4 flex flex-col sm:flex-row sm:items-end gap-3">
                  <div className="flex-1">
                    <label
                      htmlFor="wiz-room-code"
                      className="block text-xs font-bold uppercase tracking-wider text-[#FDE68A] mb-1.5"
                    >
                      6-Digit Numeric Access Code (Leading Zeros Preserved)
                    </label>
                    <div className="relative">
                      <KeyRound className="w-4 h-4 text-[#F5B731] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        id="wiz-room-code"
                        data-testid="wiz-room-code-input"
                        type="text"
                        inputMode="numeric"
                        maxLength={6}
                        value={settings.roomCode ?? ''}
                        onChange={(e) =>
                          patchSettings({
                            roomCode: e.target.value.replace(/\D/g, '').slice(0, 6),
                          })
                        }
                        placeholder="042819"
                        className="trc-mono w-full min-h-[46px] rounded-xl border border-slate-700 bg-[#0C1432] pl-10 pr-4 text-xl font-extrabold tracking-[0.35em] text-white"
                      />
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      patchSettings({ roomCode: generateSixDigitRoomCode() })
                    }
                    className="trc-btn-ghost inline-flex items-center justify-center gap-1.5 min-h-[46px] rounded-xl px-4 text-xs font-bold text-sky-300 cursor-pointer whitespace-nowrap"
                  >
                    <RefreshCw className="w-4 h-4" aria-hidden="true" />
                    <span>Generate Code</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* STEP 10: SPECTATOR ACCESS */}
          {stepIndex === 9 && (
            <div className="flex flex-col gap-4">
              <div>
                <h1 className="trc-display text-xl sm:text-2xl font-extrabold text-white">
                  10. Spectator Broadcast Permissions
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-slate-300">
                  Spectator access is controlled independently from contestant room locks. Spectators are strictly read-only — they can never submit answers, skip, or see hidden answers early.
                </p>
              </div>

              <div className="flex flex-col gap-3">
                <label className="flex items-start gap-3 rounded-2xl border border-slate-700/70 bg-[#080F26] p-4 cursor-pointer">
                  <input
                    type="checkbox"
                    data-testid="wiz-allow-spectators"
                    checked={settings.allowSpectators}
                    onChange={(e) =>
                      patchSettings({ allowSpectators: e.target.checked })
                    }
                    className="mt-1 h-4 w-4 accent-[#38BDF8]"
                  />
                  <div>
                    <div className="text-sm font-bold text-white flex items-center gap-2">
                      <Eye className="w-4 h-4 text-sky-300" aria-hidden="true" />
                      <span>Enable Read-Only Spectator Broadcast</span>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-300">
                      Allows viewers to watch live matches, Host Chidi commentary, podiums, standings, and the animated elimination bracket.
                    </p>
                  </div>
                </label>

                {settings.allowSpectators && (
                  <label className="flex items-start gap-3 rounded-2xl border border-sky-400/40 bg-[#0B193D] p-4 cursor-pointer">
                    <input
                      type="checkbox"
                      data-testid="wiz-spectators-without-code"
                      checked={settings.allowSpectatorsWithoutCode}
                      onChange={(e) =>
                        patchSettings({
                          allowSpectatorsWithoutCode: e.target.checked,
                        })
                      }
                      className="mt-1 h-4 w-4 accent-[#38BDF8]"
                    />
                    <div>
                      <div className="text-sm font-bold text-white">
                        Allow Spectators to Watch Locked Rooms Without the 6-Digit Code
                      </div>
                      <p className="mt-0.5 text-xs text-slate-300">
                        Recommended for live studio showcases: keep contestant seats protected by your 6-digit code while letting fans watch freely in SPECTATOR VIEW.
                      </p>
                    </div>
                  </label>
                )}
              </div>
            </div>
          )}

          {/* STEP 11: ENTRY & PRIZE POOL (SIMULATED DEMO) */}
          {stepIndex === 10 && (
            <div className="flex flex-col gap-4">
              <div>
                <h1 className="trc-display text-xl sm:text-2xl font-extrabold text-white">
                  11. Entry Type &amp; Simulated Coin Pool
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-slate-300">
                  Configure a Free tournament or preview a simulated TRC Coin Entry pool. Platform commission is operator-controlled and immutable.
                </p>
              </div>

              <div className="rounded-xl border border-amber-400/50 bg-[#271E0D] px-4 py-2.5 text-xs text-amber-200">
                <strong>DEMO NOTICE:</strong> {DEMO_ENTRY_DISCLAIMER}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  data-testid="wiz-entry-FREE"
                  onClick={() => patchSettings({ entryType: 'FREE', entryFeeCoins: 0 })}
                  className={`rounded-2xl border-2 p-4 text-left cursor-pointer ${
                    settings.entryType === 'FREE'
                      ? 'border-emerald-400 bg-[#0B2A26] text-white'
                      : 'border-slate-700/70 bg-[#080F26] text-slate-300'
                  }`}
                >
                  <div className="trc-display text-base font-extrabold text-white">
                    Free Entry Tournament
                  </div>
                  <p className="mt-1 text-xs text-slate-300">
                    Open community play for glory, rankings, and bragging rights.
                  </p>
                </button>

                <button
                  type="button"
                  data-testid="wiz-entry-COIN_ENTRY"
                  onClick={() =>
                    patchSettings({
                      entryType: 'COIN_ENTRY',
                      entryFeeCoins: Math.max(50, settings.entryFeeCoins || 200),
                    })
                  }
                  className={`rounded-2xl border-2 p-4 text-left cursor-pointer ${
                    settings.entryType === 'COIN_ENTRY'
                      ? 'border-[#F5B731] bg-[#281F0E] text-white'
                      : 'border-slate-700/70 bg-[#080F26] text-slate-300'
                  }`}
                >
                  <div className="trc-display text-base font-extrabold text-white flex items-center gap-1.5">
                    <Coins className="w-4 h-4 text-[#F5B731]" aria-hidden="true" />
                    <span>Coin Entry (Simulated Preview)</span>
                  </div>
                  <p className="mt-1 text-xs text-slate-300">
                    Preview entry fee, gross pool, {PLATFORM_COMMISSION_PERCENT}% operator commission, and net payouts.
                  </p>
                </button>
              </div>

              {settings.entryType === 'COIN_ENTRY' && (
                <div className="rounded-2xl border border-slate-700/70 bg-[#080F26] p-4 flex flex-col gap-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="wiz-coin-fee"
                      className="text-xs font-bold uppercase tracking-wider text-slate-200"
                    >
                      Simulated Entry Fee (TRC Coins per Player)
                    </label>
                    <input
                      id="wiz-coin-fee"
                      data-testid="wiz-coin-fee-input"
                      type="number"
                      min={50}
                      max={10000}
                      step={50}
                      value={settings.entryFeeCoins}
                      onChange={(e) =>
                        patchSettings({
                          entryFeeCoins: Math.max(
                            50,
                            Math.min(10000, Number(e.target.value) || 50)
                          ),
                        })
                      }
                      className="trc-mono w-32 rounded-xl border border-[#F5B731]/70 bg-[#0D1638] px-3 py-1.5 text-right text-base font-extrabold text-[#FDE68A]"
                    />
                  </div>

                  <div className="grid grid-cols-3 gap-2.5 text-center pt-2 border-t border-white/10">
                    <div className="rounded-xl bg-[#0C1534] p-2.5">
                      <div className="text-[10px] text-slate-400">
                        Projected Gross ({settings.maxCapacity} players)
                      </div>
                      <div className="trc-mono mt-0.5 text-sm font-bold text-white">
                        {paymentPreview.grossPoolCoins.toLocaleString()} Coins
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#0C1534] p-2.5">
                      <div className="text-[10px] text-slate-400">
                        Platform Fee ({PLATFORM_COMMISSION_PERCENT}% Fixed)
                      </div>
                      <div className="trc-mono mt-0.5 text-sm font-bold text-[#F97360]">
                        −{paymentPreview.platformCommissionCoins.toLocaleString()} Coins
                      </div>
                    </div>
                    <div className="rounded-xl bg-[#0C1534] p-2.5">
                      <div className="text-[10px] text-slate-400">
                        Est. Net Prize Pool
                      </div>
                      <div className="trc-mono mt-0.5 text-sm font-bold text-emerald-300">
                        {paymentPreview.netPrizePoolCoins.toLocaleString()} Coins
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* STEP 12: PRIZE DISTRIBUTION & FINAL REVIEW */}
          {stepIndex === 11 && (
            <div className="flex flex-col gap-4">
              <div>
                <h1 className="trc-display text-xl sm:text-2xl font-extrabold text-white">
                  12. Prize Distribution &amp; Review
                </h1>
                <p className="mt-1 text-xs sm:text-sm text-slate-300">
                  Choose how the net prize pool splits across top placements. Custom shares must equal exactly 100%. Organizers cannot take a custom commission or withdraw pool funds.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    ['WINNER_TAKES_ALL', 'Winner Takes All (100%)'],
                    ['TOP_2', 'Top 2 (70 / 30)'],
                    ['TOP_3', 'Top 3 (60 / 25 / 15)'],
                    ['CUSTOM', 'Custom Split'],
                  ] as Array<[PrizeSplitPreset, string]>
                ).map(([preset, label]) => {
                  const active = settings.prizeDistribution.preset === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      data-testid={`wiz-prize-preset-${preset}`}
                      onClick={() => handlePresetPrize(preset)}
                      className={`min-h-[44px] rounded-xl border px-3 py-2 text-xs font-bold cursor-pointer ${
                        active
                          ? 'border-[#F5B731] bg-[#281F0E] text-[#FDE68A]'
                          : 'border-slate-700/70 bg-[#080F26] text-slate-300'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>

              <div className="rounded-2xl border border-slate-700/70 bg-[#080F26] p-4 flex flex-col gap-2.5">
                {settings.prizeDistribution.tiers.map((tier, idx) => {
                  const estCoins =
                    paymentPreview.payoutsByRank.find((p) => p.rank === tier.rank)
                      ?.estimatedCoins ?? 0;
                  return (
                    <div
                      key={tier.rank}
                      className="flex items-center justify-between gap-3 rounded-xl border border-slate-800 bg-[#0C1534] px-3 py-2"
                    >
                      <span className="text-xs font-bold text-white">
                        {tier.label}
                      </span>
                      <div className="flex items-center gap-3">
                        {settings.entryType === 'COIN_ENTRY' && (
                          <span className="trc-mono text-xs text-emerald-300">
                            ~{estCoins.toLocaleString()} Coins
                          </span>
                        )}
                        <div className="flex items-center gap-1">
                          <input
                            type="number"
                            min={0}
                            max={100}
                            aria-label={`${tier.label} percentage`}
                            data-testid={`wiz-tier-pct-${tier.rank}`}
                            value={tier.percentage}
                            onChange={(e) =>
                              handleCustomTierPercent(idx, e.target.value)
                            }
                            className="trc-mono w-16 rounded-lg border border-slate-700 bg-[#080F26] px-2 py-1 text-right text-xs font-bold text-white"
                          />
                          <span className="text-xs text-slate-400">%</span>
                        </div>
                      </div>
                    </div>
                  );
                })}

                <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs font-bold">
                  <span className="text-slate-300">Total Distribution Share</span>
                  <span
                    data-testid="wiz-prize-total"
                    className={`trc-mono ${
                      prizeValidation.valid ? 'text-emerald-300' : 'text-[#F97360]'
                    }`}
                  >
                    {prizeValidation.totalPercent}%{' '}
                    {prizeValidation.valid ? '✓ Valid' : '(Must equal 100%)'}
                  </span>
                </div>
              </div>

              {/* Compact Summary Card */}
              <div className="rounded-2xl border border-sky-400/40 bg-[#0B1738] p-4 text-xs text-slate-200 grid grid-cols-2 sm:grid-cols-5 gap-3">
                <div>
                  <div className="text-slate-400">Mode &amp; Format</div>
                  <div className="font-bold text-white mt-0.5">
                    {settings.competitiveMode === 'SPEED_CHALLENGE'
                      ? 'Speed Challenge'
                      : settings.competitiveMode === 'ELADA_LADDER'
                        ? 'Elada Ladder'
                        : 'Risk & Reward'}{' '}
                    · {settings.matchFormat === 2 ? '1v1' : `${settings.matchFormat}-Player`}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Official Host</div>
                  <div className="font-bold text-[#FDE68A] mt-0.5">
                    {getStudioHost(settings.officialHostId).name}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Size &amp; Rounds</div>
                  <div className="font-bold text-white mt-0.5">
                    Max {settings.maxCapacity} · {progressionPlan.totalRounds} Rounds
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Topic</div>
                  <div className="font-bold text-white mt-0.5">
                    {CATEGORY_LABEL_MAP[settings.category]?.shortLabel ?? settings.category}
                    {settings.competitiveMode === 'ELADA_LADDER'
                      ? ' · 12 Rungs'
                      : ` · ${settings.questionsPerMatch} Qs`}
                  </div>
                </div>
                <div>
                  <div className="text-slate-400">Access</div>
                  <div className="font-bold text-white mt-0.5">
                    {settings.visibility === 'PUBLIC' ? 'Public' : 'Unlisted'} ·{' '}
                    {settings.isRoomLocked ? '6-Digit Locked' : 'Open'}
                  </div>
                </div>
              </div>
            </div>
          )}

          {errorMsg && (
            <div
              role="alert"
              data-testid="wizard-error-banner"
              className="mt-4 flex items-center gap-2 rounded-xl border border-[#F97360]/70 bg-[#2E111B] px-3.5 py-2.5 text-xs font-semibold text-[#FCA5A5]"
            >
              <AlertCircle className="w-4 h-4 shrink-0 text-[#F97360]" aria-hidden="true" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Wizard Navigation Bar */}
          <div className="mt-6 pt-4 border-t border-white/10 flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={stepIndex === 0}
              onClick={handlePrev}
              className="trc-btn-ghost inline-flex items-center gap-1.5 min-h-[44px] rounded-xl px-4 text-xs sm:text-sm font-semibold text-white cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ArrowLeft className="w-4 h-4" aria-hidden="true" />
              <span>Previous</span>
            </button>

            {stepIndex < WIZARD_STEPS.length - 1 ? (
              <button
                type="button"
                data-testid="wizard-next-btn"
                onClick={handleNext}
                className="trc-btn-gold inline-flex items-center gap-1.5 min-h-[44px] rounded-xl px-5 text-xs sm:text-sm font-extrabold cursor-pointer"
              >
                <span>Next Step</span>
                <ArrowRight className="w-4 h-4" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                data-testid="wizard-submit-btn"
                disabled={submitting || !prizeValidation.valid}
                onClick={handleSubmitFinal}
                className="trc-btn-gold inline-flex items-center gap-2 min-h-[46px] rounded-xl px-6 text-sm font-extrabold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Trophy className="w-4 h-4" aria-hidden="true" />
                <span>{submitting ? 'Creating…' : 'Create Tournament'}</span>
              </button>
            )}
          </div>
        </main>
      </div>

      <footer className="mt-4 text-center text-xs text-slate-400 py-1">
        <Users className="w-3.5 h-3.5 inline mr-1" aria-hidden="true" />
        Scoring &amp; format rules lock permanently once your tournament begins.
      </footer>
    </div>
  );
};
