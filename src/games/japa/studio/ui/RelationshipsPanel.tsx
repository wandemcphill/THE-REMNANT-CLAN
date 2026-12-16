import React, { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  Coffee,
  Heart,
  ShieldCheck,
  Sparkles,
  Users,
  X,
} from 'lucide-react';
import { CityId, Phase4HubTab } from '../contracts/types';
import {
  ConsentBoundaryPatch,
  EMOTION_KEYS,
  EmotionKey,
  listSocialVenuesForCity,
  LocationBoundaryMode,
  Phase4ActionResult,
  RelationshipBond,
  RelationshipStage,
  RelationshipsState,
  SocialInteractionKind,
} from '@/lib/japa/phase4';

interface RelationshipsPanelProps {
  cityId: CityId;
  activeTab: Phase4HubTab;
  dominantMoodLabel: string;
  relationshipsState: RelationshipsState;
  onSelectTab: (tab: Phase4HubTab) => void;
  onSocialInteract: (
    subjectId: string,
    interactionKind: SocialInteractionKind,
    venueId?: string,
  ) => Promise<Phase4ActionResult | null>;
  onProposeStage: (
    subjectId: string,
    targetStage: RelationshipStage,
  ) => Promise<Phase4ActionResult | null>;
  onUpdateBoundaries: (patch: ConsentBoundaryPatch) => Promise<Phase4ActionResult | null>;
  onToggleBlock: (subjectId: string, blocked?: boolean) => Promise<Phase4ActionResult | null>;
  onReportSubject: (subjectId: string, reason?: string) => Promise<Phase4ActionResult | null>;
  onClose: () => void;
}

const EMOTION_META: Record<
  EmotionKey,
  { label: string; hint: string; inverse?: boolean }
> = {
  connection: { label: 'Connection', hint: 'Depth of daily human contact' },
  trust: { label: 'Trust', hint: 'Reliability & emotional safety across bonds' },
  mood: { label: 'Mood', hint: 'Current emotional uplift & ease' },
  stress: { label: 'Stress', hint: 'Lower is calmer and more grounded', inverse: true },
  belonging: { label: 'Belonging', hint: 'Sense of home in your current city' },
  confidence: { label: 'Confidence', hint: 'Poise in conversation and milestones' },
};

const STAGE_LABELS: Record<RelationshipStage, string> = {
  acquaintance: 'Acquaintance',
  friend: 'Friend',
  close_friend: 'Close Friend',
  dating: 'Dating',
  exclusive: 'Exclusive Partner',
  married: 'Spouse',
  estranged: 'Estranged',
};

function getNextStageOptions(bond: RelationshipBond): RelationshipStage[] {
  switch (bond.stage) {
    case 'acquaintance':
      return ['friend'];
    case 'friend':
      return ['close_friend', 'dating'];
    case 'close_friend':
      return ['dating'];
    case 'dating':
      return ['exclusive'];
    case 'exclusive':
      return ['married'];
    default:
      return [];
  }
}

export const RelationshipsPanel: React.FC<RelationshipsPanelProps> = ({
  cityId,
  activeTab,
  dominantMoodLabel,
  relationshipsState,
  onSelectTab,
  onSocialInteract,
  onProposeStage,
  onUpdateBoundaries,
  onToggleBlock,
  onReportSubject,
  onClose,
}) => {
  const { emotions, boundaries, bonds, memories } = relationshipsState;

  const sortedBonds = useMemo(() => {
    return [...bonds].sort((a, b) => {
      if (a.blocked !== b.blocked) return a.blocked ? 1 : -1;
      const aCity = a.cityId === cityId ? 0 : 1;
      const bCity = b.cityId === cityId ? 0 : 1;
      if (aCity !== bCity) return aCity - bCity;
      return b.affinity - a.affinity;
    });
  }, [bonds, cityId]);

  const activeUnblockedBonds = useMemo(
    () => sortedBonds.filter((b) => !b.blocked),
    [sortedBonds],
  );

  const [selectedVenueSubjectId, setSelectedVenueSubjectId] = useState<string>(
    activeUnblockedBonds[0]?.subjectId ?? '',
  );

  useEffect(() => {
    if (
      !activeUnblockedBonds.some((b) => b.subjectId === selectedVenueSubjectId) &&
      activeUnblockedBonds[0]
    ) {
      setSelectedVenueSubjectId(activeUnblockedBonds[0].subjectId);
    }
  }, [activeUnblockedBonds, selectedVenueSubjectId]);

  // Controlled consent & boundary editor state
  const [allowSocialInvites, setAllowSocialInvites] = useState(boundaries.allowSocialInvites);
  const [allowRomanceInvites, setAllowRomanceInvites] = useState(boundaries.allowRomanceInvites);
  const [allowSharedEventInvites, setAllowSharedEventInvites] = useState(
    boundaries.allowSharedEventInvites,
  );
  const [locationBoundary, setLocationBoundary] = useState<LocationBoundaryMode>(
    boundaries.locationBoundary,
  );
  const [commitmentPreference, setCommitmentPreference] = useState(
    boundaries.commitmentPreference,
  );
  const [boundaryFeedback, setBoundaryFeedback] = useState<string | null>(null);

  useEffect(() => {
    setAllowSocialInvites(boundaries.allowSocialInvites);
    setAllowRomanceInvites(boundaries.allowRomanceInvites);
    setAllowSharedEventInvites(boundaries.allowSharedEventInvites);
    setLocationBoundary(boundaries.locationBoundary);
    setCommitmentPreference(boundaries.commitmentPreference);
  }, [boundaries]);

  const venues = useMemo(
    () =>
      listSocialVenuesForCity(cityId).sort(
        (a, b) => (a.cityScope === cityId ? -1 : 0) - (b.cityScope === cityId ? -1 : 0),
      ),
    [cityId],
  );

  const handleSaveBoundaries = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await onUpdateBoundaries({
      allowSocialInvites,
      allowRomanceInvites,
      allowSharedEventInvites,
      locationBoundary,
      commitmentPreference,
    });
    if (res) {
      setBoundaryFeedback(res.message);
    }
  };

  const tabs: ReadonlyArray<{
    id: Phase4HubTab;
    label: string;
    Icon: React.FC<{ className?: string }>;
  }> = [
    { id: 'emotions', label: 'Emotions', Icon: Sparkles },
    { id: 'bonds', label: 'Bonds', Icon: Heart },
    { id: 'venues', label: 'Social Venues', Icon: Coffee },
    { id: 'boundaries', label: 'Boundaries', Icon: ShieldCheck },
    { id: 'memories', label: 'Memories', Icon: Clock },
  ];

  return (
    <div
      role="dialog"
      aria-label="Relationships, Emotions and Boundaries Hub"
      data-testid="japa-relationships-panel"
      className="pointer-events-auto w-[min(94vw,660px)] max-h-[min(56vh,500px)] flex flex-col rounded-md border border-[#d99b43]/55 text-[#f4f1ea] shadow-2xl"
      style={{ backgroundColor: 'rgba(13, 16, 22, 0.95)' }}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-white/10 shrink-0">
        <div className="min-w-0">
          <div className="flex items-baseline gap-2 flex-wrap">
            <h2 className="font-display font-semibold text-base text-[#f7f4ec]">
              Relationships &amp; Emotional Life
            </h2>
            <span className="text-xs font-mono-num text-[#e6b15c]">
              {dominantMoodLabel}
            </span>
          </div>
          <p className="text-xs text-[#aba598] truncate">
            {activeUnblockedBonds.length} adult bonds (18+) · {memories.length} recorded memories · Consent-first boundaries
          </p>
        </div>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Close Relationships Hub"
          onClick={(e) => {
            e.currentTarget.blur();
            onClose();
          }}
          className="h-7 px-2 rounded border border-white/12 text-xs text-[#c7c1b5] hover:text-white hover:border-white/30 flex items-center gap-1 cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
          <span>Esc</span>
        </button>
      </div>

      {/* Tab Bar */}
      <div className="flex items-center border-b border-white/10 px-2 overflow-x-auto shrink-0">
        {tabs.map(({ id, label, Icon }) => {
          const active = activeTab === id;
          return (
            <button
              key={id}
              type="button"
              tabIndex={-1}
              data-phase4-tab={id}
              onClick={(e) => {
                e.currentTarget.blur();
                onSelectTab(id);
              }}
              className={`px-3 py-2.5 text-xs font-medium flex items-center gap-1.5 border-b-2 transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'border-[#d99b43] text-[#f7f4ec]'
                  : 'border-transparent text-[#a8a295] hover:text-[#ebe7de]'
              }`}
            >
              <Icon className="w-3.5 h-3.5 text-[#d99b43]" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Content */}
      <div className="p-4 overflow-y-auto flex-1 flex flex-col gap-4">
        {activeTab === 'emotions' && (
          <>
            <div className="p-3 rounded border border-[#d99b43]/35 bg-[#d99b43]/[0.06] flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="text-[10px] uppercase tracking-[0.12em] text-[#e5b25b]">
                  Current Emotional Climate
                </div>
                <div className="text-sm font-semibold text-[#f7f4ec] mt-0.5">
                  {dominantMoodLabel}
                </div>
              </div>
              <div className="text-xs text-[#c7c1b5] font-mono-num">
                Trust {Math.round(emotions.trust)} · Mood {Math.round(emotions.mood)} · Stress{' '}
                {Math.round(emotions.stress)}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {EMOTION_KEYS.map((key) => {
                const val = Math.round(emotions[key]);
                const meta = EMOTION_META[key];
                const barColor = meta.inverse
                  ? val >= 65
                    ? '#c96250'
                    : '#76a68a'
                  : val < 35
                    ? '#c96250'
                    : '#d99b43';
                return (
                  <div
                    key={key}
                    className="p-3 rounded border border-white/10 bg-white/[0.02] flex flex-col gap-1.5"
                  >
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="text-xs font-medium text-[#f5f2eb]">{meta.label}</span>
                      <span className="font-mono-num text-xs text-[#e5b25b]">{val} / 100</span>
                    </div>
                    <div className="w-full h-1.5 rounded-[2px] bg-white/10 overflow-hidden">
                      <div
                        className="h-full transition-[width] duration-300"
                        style={{
                          width: `${Math.max(0, Math.min(100, val))}%`,
                          backgroundColor: barColor,
                        }}
                      />
                    </div>
                    <div className="text-[11px] text-[#9f998d]">{meta.hint}</div>
                  </div>
                );
              })}
            </div>
          </>
        )}

        {activeTab === 'bonds' && (
          <div className="flex flex-col gap-2.5" data-testid="phase4-bonds-list">
            {sortedBonds.map((bond) => {
              const nextStages = getNextStageOptions(bond);
              const isLocal = bond.cityId === cityId;
              return (
                <div
                  key={bond.subjectId}
                  data-bond-id={bond.subjectId}
                  className={`p-3 rounded border flex flex-col gap-2.5 ${
                    bond.blocked
                      ? 'border-white/8 bg-white/[0.01] opacity-65'
                      : 'border-white/12 bg-white/[0.02]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-baseline gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-[#f7f4ec]">
                          {bond.displayName}
                        </span>
                        <span className="text-[11px] font-mono-num text-[#aba598]">
                          Age {bond.ageYears} · {STAGE_LABELS[bond.stage]}
                        </span>
                        {bond.familyRole !== 'none' && (
                          <span className="text-[11px] text-[#e6b15c]">
                            · {bond.familyRole.replace('_', ' ')}
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-[#aba598]">
                        {bond.occupation} ·{' '}
                        <span className="capitalize">{bond.cityId}</span>
                        {isLocal ? ' (Current District)' : ''}
                        {bond.romanticConsent === 'declined'
                          ? ' · Romance declined (respected)'
                          : bond.romanticConsent === 'mutual'
                            ? ' · Mutual romance consent'
                            : ''}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        tabIndex={-1}
                        data-block-bond={bond.subjectId}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          void onToggleBlock(bond.subjectId, !bond.blocked);
                        }}
                        className="px-2 py-1 rounded border border-white/15 text-[11px] text-[#d5cfc3] hover:border-[#c95b4b] hover:text-[#f2a294] cursor-pointer whitespace-nowrap"
                      >
                        {bond.blocked ? 'Unblock' : 'Block'}
                      </button>
                      {!bond.reported && (
                        <button
                          type="button"
                          tabIndex={-1}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            void onReportSubject(bond.subjectId, 'Boundary concern');
                          }}
                          className="px-2 py-1 rounded border border-white/15 text-[11px] text-[#aba598] hover:border-[#d99b43] hover:text-white cursor-pointer whitespace-nowrap"
                        >
                          Report
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Distinct relationship metrics */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono-num">
                    <div>
                      <span className="text-[#9e988c]">Affinity</span>{' '}
                      <span className="text-[#f4f1ea]">{Math.round(bond.affinity)}</span>
                    </div>
                    <div>
                      <span className="text-[#9e988c]">Trust</span>{' '}
                      <span className="text-[#f4f1ea]">{Math.round(bond.trust)}</span>
                    </div>
                    <div>
                      <span className="text-[#9e988c]">Compat.</span>{' '}
                      <span className="text-[#f4f1ea]">{Math.round(bond.compatibility)}</span>
                    </div>
                    <div>
                      <span className="text-[#9e988c]">Satisf.</span>{' '}
                      <span className="text-[#f4f1ea]">{Math.round(bond.satisfaction)}</span>
                    </div>
                  </div>

                  {!bond.blocked && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                      {(
                        [
                          { kind: 'converse', label: 'Converse' },
                          { kind: 'deep_talk', label: 'Deep Talk' },
                          { kind: 'celebrate', label: 'Celebrate' },
                          { kind: 'apologize', label: 'Apologize' },
                        ] as const
                      ).map((act) => (
                        <button
                          key={act.kind}
                          type="button"
                          tabIndex={-1}
                          data-bond-action={`${bond.subjectId}:${act.kind}`}
                          onClick={(e) => {
                            e.currentTarget.blur();
                            void onSocialInteract(bond.subjectId, act.kind);
                          }}
                          className="px-2.5 py-1 rounded bg-white/[0.06] hover:bg-[#d99b43] hover:text-[#111317] text-xs text-[#e9e4d9] transition-colors cursor-pointer whitespace-nowrap"
                        >
                          {act.label}
                        </button>
                      ))}

                      {nextStages.map((stage) => {
                        const isRomantic =
                          stage === 'dating' || stage === 'exclusive' || stage === 'married';
                        const disabled =
                          isRomantic &&
                          (bond.romanticConsent === 'declined' || !boundaries.allowRomanceInvites);
                        return (
                          <button
                            key={stage}
                            type="button"
                            tabIndex={-1}
                            disabled={disabled}
                            data-propose-stage={`${bond.subjectId}:${stage}`}
                            onClick={(e) => {
                              e.currentTarget.blur();
                              void onProposeStage(bond.subjectId, stage);
                            }}
                            className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap ${
                              disabled
                                ? 'border border-white/10 text-[#7d786f] cursor-not-allowed'
                                : 'border border-[#d99b43]/70 text-[#e8b45c] hover:bg-[#d99b43] hover:text-[#111317] cursor-pointer'
                            }`}
                          >
                            Propose {STAGE_LABELS[stage]}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {activeTab === 'venues' && (
          <>
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 p-3 rounded border border-white/10 bg-white/[0.02]">
              <label className="flex-1 flex flex-col gap-1 text-xs">
                <span className="text-[#c5bfb2] flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-[#d99b43]" />
                  <span>Invite Adult Companion (18+)</span>
                </span>
                <select
                  value={selectedVenueSubjectId}
                  onChange={(e) => setSelectedVenueSubjectId(e.target.value)}
                  data-testid="phase4-venue-companion-select"
                  className="px-3 py-2 rounded bg-[#181d26] border border-white/15 text-xs sm:text-sm text-[#f7f4ec] focus:outline-none focus:border-[#d99b43]"
                >
                  {activeUnblockedBonds.map((b) => (
                    <option key={b.subjectId} value={b.subjectId}>
                      {b.displayName} (Age {b.ageYears} · {STAGE_LABELS[b.stage]} · {b.cityId})
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex flex-col gap-2">
              {venues.map((venue) => (
                <div
                  key={venue.venueId}
                  className="p-3 rounded border border-white/10 bg-white/[0.02] flex items-start justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="text-xs sm:text-sm font-medium text-[#f5f2eb]">
                      {venue.name}
                    </div>
                    <div className="text-[11px] text-[#aba598] mt-0.5">{venue.description}</div>
                    <div className="mt-1 text-[11px] font-mono-num text-[#d9a654]">
                      Affinity +{venue.bondDeltas.affinity} · Trust +{venue.bondDeltas.trust} ·
                      Satisfaction +{venue.bondDeltas.satisfaction}
                    </div>
                  </div>
                  <button
                    type="button"
                    tabIndex={-1}
                    disabled={!selectedVenueSubjectId}
                    data-venue-hangout={venue.venueId}
                    onClick={(e) => {
                      e.currentTarget.blur();
                      if (selectedVenueSubjectId) {
                        void onSocialInteract(
                          selectedVenueSubjectId,
                          'venue_hangout',
                          venue.venueId,
                        );
                      }
                    }}
                    className="px-3 py-1.5 rounded bg-[#d99b43] text-[#111317] text-xs font-semibold hover:bg-[#e5aa54] disabled:opacity-40 cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Spend Time
                  </button>
                </div>
              ))}
            </div>
          </>
        )}

        {activeTab === 'boundaries' && (
          <form onSubmit={handleSaveBoundaries} className="flex flex-col gap-3.5">
            <div className="p-3 rounded border border-white/10 bg-white/[0.02] flex flex-col gap-2.5">
              <div className="text-[11px] uppercase tracking-[0.12em] text-[#a59f92]">
                Consent &amp; Personal Preferences
              </div>

              <label className="flex items-center justify-between gap-3 text-xs text-[#ebe7de] cursor-pointer">
                <span>Allow adult social invitations</span>
                <input
                  type="checkbox"
                  checked={allowSocialInvites}
                  onChange={(e) => setAllowSocialInvites(e.target.checked)}
                  data-testid="boundary-social-toggle"
                  className="w-4 h-4 accent-[#d99b43]"
                />
              </label>

              <label className="flex items-center justify-between gap-3 text-xs text-[#ebe7de] cursor-pointer">
                <span>Allow adult romantic proposals (18+ mutual consent)</span>
                <input
                  type="checkbox"
                  checked={allowRomanceInvites}
                  onChange={(e) => setAllowRomanceInvites(e.target.checked)}
                  data-testid="boundary-romance-toggle"
                  className="w-4 h-4 accent-[#d99b43]"
                />
              </label>

              <label className="flex items-center justify-between gap-3 text-xs text-[#ebe7de] cursor-pointer">
                <span>Allow shared district event invitations</span>
                <input
                  type="checkbox"
                  checked={allowSharedEventInvites}
                  onChange={(e) => setAllowSharedEventInvites(e.target.checked)}
                  className="w-4 h-4 accent-[#d99b43]"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[#c5bfb2]">Location Visibility Boundary</span>
                <select
                  value={locationBoundary}
                  onChange={(e) => setLocationBoundary(e.target.value as LocationBoundaryMode)}
                  data-testid="boundary-location-select"
                  className="px-3 py-2 rounded bg-[#181d26] border border-white/15 text-xs sm:text-sm text-[#f7f4ec] focus:outline-none focus:border-[#d99b43]"
                >
                  <option value="off">Off (Private)</option>
                  <option value="close_bonds">Close Bonds Only</option>
                  <option value="district_only">District Presence Only</option>
                </select>
              </label>

              <label className="flex flex-col gap-1 text-xs">
                <span className="text-[#c5bfb2]">Commitment Stance</span>
                <select
                  value={commitmentPreference}
                  onChange={(e) =>
                    setCommitmentPreference(
                      e.target.value as
                        | 'open_to_friendship'
                        | 'dating_intentionally'
                        | 'focused_on_career',
                    )
                  }
                  className="px-3 py-2 rounded bg-[#181d26] border border-white/15 text-xs sm:text-sm text-[#f7f4ec] focus:outline-none focus:border-[#d99b43]"
                >
                  <option value="open_to_friendship">Open to Friendship</option>
                  <option value="dating_intentionally">Dating Intentionally</option>
                  <option value="focused_on_career">Focused on Career</option>
                </select>
              </label>
            </div>

            <div className="flex items-center justify-between gap-3">
              <span className="text-xs text-[#c7c0b3]">
                {boundaryFeedback ??
                  'Boundaries apply immediately to proposals, invitations, and visibility.'}
              </span>
              <button
                type="submit"
                data-testid="boundary-save-btn"
                className="px-4 py-2 rounded bg-[#d99b43] text-[#111317] text-xs font-semibold hover:bg-[#e5aa54] cursor-pointer whitespace-nowrap"
              >
                Save Boundaries
              </button>
            </div>

            {boundaries.blockedSubjectIds.length > 0 && (
              <div className="p-3 rounded border border-white/10 bg-white/[0.02] flex flex-col gap-2">
                <div className="text-[11px] uppercase tracking-[0.12em] text-[#a59f92]">
                  Blocked Contacts ({boundaries.blockedSubjectIds.length})
                </div>
                {boundaries.blockedSubjectIds.map((sid) => {
                  const found = bonds.find((b) => b.subjectId === sid);
                  return (
                    <div
                      key={sid}
                      className="flex items-center justify-between gap-2 text-xs text-[#dcd6c9]"
                    >
                      <span>{found?.displayName ?? sid}</span>
                      <button
                        type="button"
                        tabIndex={-1}
                        onClick={(e) => {
                          e.currentTarget.blur();
                          void onToggleBlock(sid, false);
                        }}
                        className="px-2 py-1 rounded border border-white/15 text-[11px] hover:border-[#d99b43] cursor-pointer"
                      >
                        Unblock
                      </button>
                    </div>
                  );
                })}
              </div>
            )}
          </form>
        )}

        {activeTab === 'memories' && (
          <div className="flex flex-col gap-2" data-testid="phase4-memories-list">
            {memories.length === 0 ? (
              <p className="text-xs text-[#9b9589]">
                No shared memories logged yet. Converse with a neighbor or visit a social venue.
              </p>
            ) : (
              [...memories].reverse().map((mem) => {
                const shortTime = new Date(mem.atIso).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                });
                return (
                  <div
                    key={mem.memoryId}
                    className="px-3 py-2.5 rounded border border-white/10 bg-white/[0.02] flex items-start justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-[10px] uppercase tracking-[0.12em] text-[#d99b43]">
                        <span>{mem.category.replace('_', ' ')}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#aba598]">{mem.cityId}</span>
                        <span aria-hidden="true">·</span>
                        <span className="text-[#cfc9bc]">{mem.subjectName}</span>
                      </div>
                      <div className="text-xs sm:text-sm font-medium text-[#f5f2eb] mt-0.5">
                        {mem.title}
                      </div>
                      <div className="text-[11px] text-[#aba598]">{mem.detail}</div>
                    </div>
                    <span className="font-mono-num text-[11px] text-[#9b9589] shrink-0">
                      {shortTime}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        )}
      </div>
    </div>
  );
};
