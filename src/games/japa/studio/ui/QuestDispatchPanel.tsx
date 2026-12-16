import React, { useMemo, useState } from 'react';
import {
  BookOpen,
  Check,
  Compass,
  Globe,
  Navigation,
  Radio,
  X,
} from 'lucide-react';
import { CityId } from '../contracts/types';
import {
  ActiveQuestHudSummary,
  getQuestDefinition,
  QuestDispatchState,
  QuestDispatchTab,
  TRC_QUEST_CATALOGUE,
} from '../sim/questDispatch';

interface QuestDispatchPanelProps {
  cityId: CityId;
  activeTab: QuestDispatchTab;
  dispatchState: QuestDispatchState;
  activeQuest: ActiveQuestHudSummary | null;
  onSelectTab: (tab: QuestDispatchTab) => void;
  onAcceptAndTrack: (questId: string) => void;
  onResolveDecision: (questId: string, choiceId: string) => void;
  onNavigateQuestWaypoint: (questId: string) => void;
  onTravelToCity: (cityId: CityId) => void;
  onClose: () => void;
}

const CITY_LABELS: Record<CityId, string> = {
  lagos: 'Lagos',
  london: 'London',
  atlanta: 'Atlanta',
  tokyo: 'Tokyo',
};

const CITY_DISTRICT_LABELS: Record<CityId, string> = {
  lagos: 'Victoria Island Crescent',
  london: 'Redchurch Terrace',
  atlanta: 'Peachtree Midtown',
  tokyo: 'Daikanyama',
};

const CATEGORY_LABELS = {
  storyline: 'Main Storyline',
  district: 'District Dispatch',
  community: 'Community Story',
} as const;

export const QuestDispatchPanel: React.FC<QuestDispatchPanelProps> = ({
  cityId,
  activeTab,
  dispatchState,
  activeQuest,
  onSelectTab,
  onAcceptAndTrack,
  onResolveDecision,
  onNavigateQuestWaypoint,
  onTravelToCity,
  onClose,
}) => {
  const [cityFilter, setCityFilter] = useState<'current' | 'all' | 'lagos' | 'london' | 'atlanta'>(
    'current',
  );

  const completedCount = useMemo(
    () => Object.values(dispatchState.records).filter((r) => r.status === 'completed').length,
    [dispatchState.records],
  );
  const activeCount = useMemo(
    () => Object.values(dispatchState.records).filter((r) => r.status === 'active').length,
    [dispatchState.records],
  );

  const visibleDispatches = useMemo(() => {
    const targetCity = cityFilter === 'current' ? cityId : cityFilter;
    const filtered =
      targetCity === 'all'
        ? TRC_QUEST_CATALOGUE
        : TRC_QUEST_CATALOGUE.filter((q) => q.cityId === targetCity);

    return [...filtered].sort((a, b) => {
      const aTracked = a.questId === dispatchState.trackedQuestId ? -2 : 0;
      const bTracked = b.questId === dispatchState.trackedQuestId ? -2 : 0;
      if (aTracked !== bTracked) return aTracked - bTracked;
      const aStatus = dispatchState.records[a.questId]?.status ?? 'available';
      const bStatus = dispatchState.records[b.questId]?.status ?? 'available';
      const order = { active: 0, available: 1, completed: 2 } as const;
      return order[aStatus] - order[bStatus];
    });
  }, [cityFilter, cityId, dispatchState.records, dispatchState.trackedQuestId]);

  const trackedDef = dispatchState.trackedQuestId
    ? getQuestDefinition(dispatchState.trackedQuestId)
    : undefined;
  const trackedRec = dispatchState.trackedQuestId
    ? dispatchState.records[dispatchState.trackedQuestId]
    : undefined;
  const currentStep =
    trackedDef && trackedRec ? trackedDef.steps[trackedRec.currentStepIndex] : undefined;

  return (
    <div
      role="dialog"
      aria-label="TRC Storyline Dispatch Hub"
      data-testid="japa-dispatch-panel"
      className="pointer-events-auto w-full max-w-3xl rounded-md border border-white/16 text-[#f3f0e8] shadow-2xl overflow-hidden"
      style={{ backgroundColor: 'rgba(13, 16, 22, 0.96)' }}
    >
      {/* Top Header */}
      <div className="px-5 py-3.5 border-b border-white/10 flex items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-base font-semibold tracking-tight text-[#f7f4ec]">
            TRC Storyline Dispatch
          </h2>
          <p className="mt-0.5 text-xs text-[#b5afa2] font-mono-num">
            {CITY_LABELS[cityId]} · {CITY_DISTRICT_LABELS[cityId]} · {completedCount}/
            {TRC_QUEST_CATALOGUE.length} resolved · {activeCount} active
          </p>
        </div>

        <button
          type="button"
          aria-label="Close TRC Storyline Dispatch"
          onClick={onClose}
          className="w-8 h-8 rounded border border-white/14 text-[#c7c2b6] hover:border-[#d99b43] hover:text-white flex items-center justify-center cursor-pointer shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Primary Segmented Tabs */}
      <div className="px-5 py-2.5 border-b border-white/10 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            data-testid="dispatch-tab-dispatches"
            onClick={() => onSelectTab('dispatches')}
            className={`h-8 px-3 rounded text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap border ${
              activeTab === 'dispatches'
                ? 'border-[#d99b43] bg-[#d99b43]/15 text-[#f7e1b5]'
                : 'border-white/10 text-[#c2bdb1] hover:border-white/25 hover:text-white'
            }`}
          >
            <Radio className="w-3.5 h-3.5 text-[#d99b43]" />
            <span>Dispatches</span>
          </button>

          <button
            type="button"
            data-testid="dispatch-tab-active"
            onClick={() => onSelectTab('active')}
            className={`h-8 px-3 rounded text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap border ${
              activeTab === 'active'
                ? 'border-[#d99b43] bg-[#d99b43]/15 text-[#f7e1b5]'
                : 'border-white/10 text-[#c2bdb1] hover:border-white/25 hover:text-white'
            }`}
          >
            <Compass className="w-3.5 h-3.5 text-[#d99b43]" />
            <span>Active Brief</span>
            {activeQuest?.isDecisionReady && (
              <span className="font-mono-num text-[10px] font-semibold text-[#f5be5b]">
                · Decision
              </span>
            )}
          </button>

          <button
            type="button"
            data-testid="dispatch-tab-chronicle"
            onClick={() => onSelectTab('chronicle')}
            className={`h-8 px-3 rounded text-xs font-medium flex items-center gap-1.5 cursor-pointer whitespace-nowrap border ${
              activeTab === 'chronicle'
                ? 'border-[#d99b43] bg-[#d99b43]/15 text-[#f7e1b5]'
                : 'border-white/10 text-[#c2bdb1] hover:border-white/25 hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5 text-[#d99b43]" />
            <span>TRC Chronicle</span>
            <span className="font-mono-num text-[11px] text-[#b8b3a6]">
              ({dispatchState.chronicle.length})
            </span>
          </button>
        </div>

        <div className="text-[11px] font-mono-num text-[#b8b3a6] whitespace-nowrap">
          +{dispatchState.totalFavorEarned} Favor · +{dispatchState.totalStandingEarned} Standing ·
          +{dispatchState.totalCivicEarned} Civic
        </div>
      </div>

      {/* Main Scrollable Content */}
      <div className="p-5 max-h-[64vh] overflow-y-auto">
        {activeTab === 'dispatches' && (
          <div className="space-y-4">
            {/* City Filter Bar */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 flex-wrap">
                {(
                  [
                    { id: 'current', label: `Current (${CITY_LABELS[cityId]})` },
                    { id: 'lagos', label: 'Lagos' },
                    { id: 'london', label: 'London' },
                    { id: 'atlanta', label: 'Atlanta' },
                    { id: 'all', label: 'All TRC Cities' },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    data-testid={`dispatch-filter-${opt.id}`}
                    onClick={() => setCityFilter(opt.id)}
                    className={`h-7 px-2.5 rounded text-[11px] font-medium cursor-pointer whitespace-nowrap border ${
                      cityFilter === opt.id
                        ? 'border-[#d99b43] bg-[#2a2216] text-[#f5e5c2]'
                        : 'border-white/10 text-[#b8b3a6] hover:border-white/25 hover:text-white'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <span className="text-[11px] text-[#9f998c]">
                Soft Favor & Standing only · Zero TRC Coin mutation
              </span>
            </div>

            {/* Dispatch Rows */}
            <div className="divide-y divide-white/10 border border-white/12 rounded-md overflow-hidden">
              {visibleDispatches.map((quest) => {
                const rec = dispatchState.records[quest.questId];
                const status = rec?.status ?? 'available';
                const isTracked = dispatchState.trackedQuestId === quest.questId;
                const isSameCity = quest.cityId === cityId;
                const step = rec ? quest.steps[rec.currentStepIndex] : quest.steps[0];
                const decisionReady =
                  status === 'active' && isSameCity && step?.kind === 'decision';

                return (
                  <div
                    key={quest.questId}
                    data-testid={`dispatch-card-${quest.questId}`}
                    className="p-4 flex flex-col sm:flex-row sm:items-start justify-between gap-4"
                    style={{
                      backgroundColor: isTracked
                        ? 'rgba(34, 28, 19, 0.72)'
                        : 'rgba(18, 22, 30, 0.65)',
                    }}
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex items-center gap-2 text-[11px] text-[#b8b3a6] flex-wrap">
                        <span className="font-mono-num text-[#e2a952] font-semibold">
                          {quest.chapterCode}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{CATEGORY_LABELS[quest.category]}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {quest.senderName} ({quest.senderRole})
                        </span>
                      </div>

                      <h3 className="text-sm font-semibold text-[#f7f4ec] leading-snug">
                        {quest.title}
                      </h3>

                      <p className="text-xs text-[#c5c0b4] leading-relaxed">{quest.briefing}</p>

                      <div className="pt-1 flex items-center gap-2.5 text-[11px] font-mono-num text-[#a8a296] flex-wrap">
                        <span>{quest.rewardSummary}</span>
                        <span aria-hidden="true">·</span>
                        {status === 'completed' ? (
                          <span className="text-[#69c98c]">
                            Resolved: {rec?.chosenDecisionLabel ?? 'Completed'}
                          </span>
                        ) : status === 'active' ? (
                          <span className="text-[#f0b455]">
                            {decisionReady
                              ? 'Decision Ready'
                              : `Step ${Math.min((rec?.currentStepIndex ?? 0) + 1, quest.steps.length)}/${quest.steps.length}: ${step?.title ?? ''}`}
                          </span>
                        ) : (
                          <span>{quest.steps.length} objectives</span>
                        )}
                      </div>
                    </div>

                    <div className="flex sm:flex-col items-stretch sm:items-end justify-end gap-2 shrink-0">
                      {status === 'completed' ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[#69c98c]">
                          <Check className="w-3.5 h-3.5" />
                          Completed
                        </span>
                      ) : !isSameCity ? (
                        <button
                          type="button"
                          data-testid={`dispatch-travel-${quest.questId}`}
                          onClick={() => {
                            onAcceptAndTrack(quest.questId);
                            onTravelToCity(quest.cityId);
                          }}
                          className="h-8 px-3 rounded border border-[#d99b43]/70 text-xs font-medium text-[#f5e5c2] hover:bg-[#2a2216] flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                        >
                          <Globe className="w-3.5 h-3.5 text-[#d99b43]" />
                          <span>Travel to {CITY_LABELS[quest.cityId]}</span>
                        </button>
                      ) : isTracked ? (
                        <button
                          type="button"
                          data-testid={`dispatch-open-brief-${quest.questId}`}
                          onClick={() => onSelectTab('active')}
                          className="h-8 px-3 rounded border border-[#d99b43] bg-[#d99b43]/20 text-xs font-semibold text-[#f8e4bc] hover:bg-[#d99b43]/30 cursor-pointer whitespace-nowrap"
                        >
                          {decisionReady ? 'Make Decision' : 'View Brief'}
                        </button>
                      ) : (
                        <button
                          type="button"
                          data-testid={`dispatch-accept-${quest.questId}`}
                          onClick={() => {
                            onAcceptAndTrack(quest.questId);
                            onSelectTab('active');
                          }}
                          className="h-8 px-3 rounded border border-white/20 hover:border-[#d99b43] text-xs font-medium text-[#f3f0e8] hover:text-white cursor-pointer whitespace-nowrap"
                          style={{ backgroundColor: 'rgba(24, 30, 40, 0.9)' }}
                        >
                          {status === 'active' ? 'Track Dispatch' : 'Accept & Track'}
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {activeTab === 'active' && (
          <div>
            {!trackedDef || !trackedRec || trackedRec.status === 'completed' ? (
              <div className="py-10 text-center space-y-3">
                <p className="text-sm text-[#d6d1c6]">
                  No active TRC storyline dispatch is currently tracked.
                </p>
                <button
                  type="button"
                  onClick={() => onSelectTab('dispatches')}
                  className="h-9 px-4 rounded border border-[#d99b43] bg-[#d99b43]/15 text-xs font-semibold text-[#f7e1b5] hover:bg-[#d99b43]/25 cursor-pointer"
                >
                  Browse District Dispatches
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Active Dispatch Overview */}
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-3.5 border-b border-white/10">
                  <div className="space-y-1">
                    <div className="text-[11px] font-mono-num text-[#e2a952] font-semibold">
                      {trackedDef.chapterCode} · {CITY_DISTRICT_LABELS[trackedDef.cityId]}
                    </div>
                    <h3 className="font-display text-lg font-semibold text-[#f7f4ec] leading-tight">
                      {trackedDef.title}
                    </h3>
                    <p className="text-xs text-[#b8b3a6]">
                      Dispatched by {trackedDef.senderName} — {trackedDef.senderRole}
                    </p>
                    <p className="text-xs text-[#d6d1c6] leading-relaxed max-w-2xl pt-0.5">
                      {trackedDef.briefing}
                    </p>
                  </div>

                  {trackedDef.cityId !== cityId ? (
                    <button
                      type="button"
                      onClick={() => onTravelToCity(trackedDef.cityId)}
                      className="h-9 px-3.5 rounded border border-[#d99b43] bg-[#d99b43]/15 text-xs font-semibold text-[#f7e1b5] hover:bg-[#d99b43]/25 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>Travel to {CITY_LABELS[trackedDef.cityId]}</span>
                    </button>
                  ) : currentStep?.waypoint ? (
                    <button
                      type="button"
                      data-testid="active-brief-go-btn"
                      onClick={() => onNavigateQuestWaypoint(trackedDef.questId)}
                      className="h-9 px-3.5 rounded border border-[#d99b43] bg-[#d99b43]/15 text-xs font-semibold text-[#f7e1b5] hover:bg-[#d99b43]/25 flex items-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0"
                    >
                      <Navigation className="w-3.5 h-3.5" />
                      <span>Go to {currentStep.waypoint.label}</span>
                    </button>
                  ) : null}
                </div>

                {/* Interactive Branching Life Decision Block (placed above checklist so both choices stay above the fold) */}
                {trackedDef.cityId === cityId &&
                  currentStep?.kind === 'decision' &&
                  currentStep.decisionOptions && (
                    <div
                      data-testid="dispatch-decision-box"
                      className="p-4 rounded-md border border-[#d99b43]/55 space-y-3"
                      style={{ backgroundColor: 'rgba(30, 24, 16, 0.72)' }}
                    >
                      <div>
                        <div className="text-xs font-semibold text-[#f0b455]">
                          TRC Storyline Decision
                        </div>
                        <p className="mt-1 text-sm text-[#f7f4ec] leading-relaxed">
                          {currentStep.decisionPrompt}
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {currentStep.decisionOptions.map((opt) => (
                          <button
                            key={opt.choiceId}
                            type="button"
                            data-testid={`dispatch-choice-${opt.choiceId}`}
                            onClick={() => onResolveDecision(trackedDef.questId, opt.choiceId)}
                            className="p-3.5 rounded-md border border-white/18 hover:border-[#d99b43] text-left flex flex-col justify-between gap-2.5 cursor-pointer transition-colors"
                            style={{ backgroundColor: 'rgba(18, 22, 30, 0.94)' }}
                          >
                            <div className="space-y-1">
                              <div className="text-xs font-semibold text-[#f7f4ec]">
                                {opt.label}
                              </div>
                              <p className="text-[11px] text-[#bcb7aa] leading-relaxed">
                                {opt.consequenceHint}
                              </p>
                            </div>
                            <div className="text-[11px] font-mono-num text-[#e2a952]">
                              +{trackedDef.baseFavorReward + opt.favorDelta} Favor · +
                              {trackedDef.baseStandingReward + opt.standingDelta} Standing · +
                              {opt.civicDelta} Civic
                            </div>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                {/* Step Checklist */}
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-[#d9d4c9]">Objective Sequence</div>
                  <ol className="space-y-2">
                    {trackedDef.steps.map((step, idx) => {
                      const done = trackedRec.completedStepIds.includes(step.stepId);
                      const isCurrent = idx === trackedRec.currentStepIndex;
                      return (
                        <li
                          key={step.stepId}
                          data-testid={`dispatch-step-${idx}`}
                          data-status={done ? 'done' : isCurrent ? 'current' : 'pending'}
                          className={`px-3.5 py-2.5 rounded border flex items-start justify-between gap-3 ${
                            done
                              ? 'border-[#3d7a57]/50 bg-[#15241c]/55'
                              : isCurrent
                                ? 'border-[#d99b43]/70 bg-[#261f15]/75'
                                : 'border-white/10 bg-white/[0.02]'
                          }`}
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <span
                              className={`mt-0.5 w-5 h-5 rounded text-[11px] font-mono-num font-semibold flex items-center justify-center shrink-0 ${
                                done
                                  ? 'bg-[#2f7d52] text-white'
                                  : isCurrent
                                    ? 'bg-[#d99b43] text-[#11141a]'
                                    : 'bg-white/10 text-[#9c978b]'
                              }`}
                            >
                              {done ? <Check className="w-3 h-3" /> : idx + 1}
                            </span>
                            <div className="min-w-0">
                              <div className="text-xs font-semibold text-[#f4f1ea]">
                                {step.title}
                              </div>
                              <div className="text-[11px] text-[#bcb7aa] mt-0.5">
                                {step.instruction}
                              </div>
                            </div>
                          </div>
                          <span className="text-[10.5px] font-mono-num text-[#a8a296] shrink-0">
                            {done ? 'Complete' : isCurrent ? 'Active' : 'Upcoming'}
                          </span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </div>
            )}
          </div>
        )}

        {activeTab === 'chronicle' && (
          <div>
            {dispatchState.chronicle.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <p className="text-sm text-[#d6d1c6]">
                  No resolved TRC storyline dispatches yet.
                </p>
                <p className="text-xs text-[#a59f92]">
                  Complete an active district dispatch in Lagos, London, or Atlanta to record your
                  branching choices in the TRC Chronicle.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/10 border border-white/12 rounded-md overflow-hidden">
                {dispatchState.chronicle.map((entry) => (
                  <div
                    key={entry.entryId}
                    data-testid={`chronicle-entry-${entry.questId}`}
                    className="p-4 space-y-1.5"
                    style={{ backgroundColor: 'rgba(18, 22, 30, 0.65)' }}
                  >
                    <div className="flex items-center justify-between gap-2 text-[11px] font-mono-num text-[#b8b3a6]">
                      <span className="text-[#e2a952] font-semibold">
                        {CITY_LABELS[entry.cityId]} · {entry.senderName}
                      </span>
                      <span>
                        +{entry.favorAwarded} Favor · +{entry.standingAwarded} Standing · +
                        {entry.civicAwarded} Civic
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-[#f7f4ec]">{entry.title}</div>
                    <div className="text-xs text-[#e5cfa0]">Decision: {entry.choiceLabel}</div>
                    <p className="text-xs text-[#c5c0b4] leading-relaxed">
                      {entry.outcomeSummary}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
