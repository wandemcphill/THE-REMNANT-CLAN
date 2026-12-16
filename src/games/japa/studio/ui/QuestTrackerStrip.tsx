import React from 'react';
import { ArrowRight, Compass, Navigation, Radio } from 'lucide-react';
import { ActiveQuestHudSummary } from '../sim/questDispatch';

interface QuestTrackerStripProps {
  activeQuest: ActiveQuestHudSummary | null;
  completedCount: number;
  totalCount: number;
  hiddenByHub: boolean;
  onOpenDispatchHub: (tab: 'dispatches' | 'active' | 'chronicle') => void;
  onNavigateWaypoint: () => void;
}

export const QuestTrackerStrip: React.FC<QuestTrackerStripProps> = ({
  activeQuest,
  completedCount,
  totalCount,
  hiddenByHub,
  onOpenDispatchHub,
  onNavigateWaypoint,
}) => {
  if (!activeQuest) {
    return (
      <div
        data-testid="japa-quest-tracker"
        data-quest-id="none"
        data-step-index="0"
        data-decision-ready="false"
        className={`${hiddenByHub ? 'hidden md:flex' : 'flex'} pointer-events-auto w-[238px] rounded-md border border-white/14 px-2.5 py-2 items-center justify-between gap-2 text-[#f3f0e8]`}
        style={{ backgroundColor: 'rgba(13, 16, 22, 0.88)' }}
      >
        <div className="min-w-0">
          <div className="text-[11px] font-medium text-[#ede8dd] truncate">TRC Dispatch Board</div>
          <div className="text-[10.5px] font-mono-num text-[#a8a296]">
            {completedCount}/{totalCount} completed
          </div>
        </div>
        <button
          type="button"
          tabIndex={-1}
          data-testid="quest-tracker-open-btn"
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenDispatchHub('dispatches');
          }}
          className="h-7 px-2.5 rounded border border-[#d99b43]/70 text-[11px] font-medium text-[#f5e6c8] hover:bg-[#2a2216] cursor-pointer whitespace-nowrap shrink-0"
        >
          Browse
        </button>
      </div>
    );
  }

  return (
    <section
      aria-label="Active TRC storyline dispatch"
      data-testid="japa-quest-tracker"
      data-quest-id={activeQuest.questId}
      data-step-index={activeQuest.stepIndex}
      data-decision-ready={activeQuest.isDecisionReady ? 'true' : 'false'}
      className={`${hiddenByHub ? 'hidden md:flex' : 'flex'} pointer-events-auto flex-col w-[238px] rounded-md border ${
        activeQuest.isDecisionReady ? 'border-[#d99b43]' : 'border-white/14'
      } text-[#f3f0e8] overflow-hidden`}
      style={{ backgroundColor: 'rgba(13, 16, 22, 0.88)' }}
    >
      {/* Header Row */}
      <div className="px-2.5 py-1.5 border-b border-white/10 flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 text-[10.5px] text-[#c7c1b4]">
          <Radio className="w-3 h-3 text-[#d99b43] shrink-0" />
          <span className="truncate font-medium text-[#e2a952]">{activeQuest.chapterCode}</span>
        </div>
        <span className="font-mono-num text-[10px] text-[#a9a396] shrink-0">
          Step {Math.min(activeQuest.stepIndex + 1, activeQuest.totalSteps)}/{activeQuest.totalSteps}
        </span>
      </div>

      {/* Body */}
      <div className="px-2.5 py-2 flex flex-col gap-1">
        <button
          type="button"
          tabIndex={-1}
          data-testid="quest-tracker-open-btn"
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenDispatchHub('active');
          }}
          className="text-left text-xs font-semibold text-[#f5f2eb] hover:text-[#f2c16b] leading-snug cursor-pointer"
        >
          {activeQuest.title}
        </button>
        <p className="text-[11px] text-[#c4bfb2] leading-snug">{activeQuest.stepInstruction}</p>
      </div>

      {/* Footer Action Bar */}
      <div className="px-2.5 py-1.5 border-t border-white/10 flex items-center justify-between gap-2">
        {activeQuest.isDecisionReady ? (
          <button
            type="button"
            tabIndex={-1}
            data-testid="quest-tracker-decision-btn"
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenDispatchHub('active');
            }}
            className="w-full h-7 px-2.5 rounded border border-[#d99b43] bg-[#d99b43]/15 hover:bg-[#d99b43]/25 text-[11px] font-semibold text-[#f7dca8] flex items-center justify-between cursor-pointer whitespace-nowrap"
          >
            <span>Make Decision</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        ) : (
          <>
            <span className="font-mono-num text-[10.5px] text-[#b8b3a6] flex items-center gap-1 min-w-0 truncate">
              <Compass className="w-3 h-3 text-[#d99b43] shrink-0" />
              {activeQuest.distanceMeters !== null
                ? `${activeQuest.distanceMeters}m · ${activeQuest.waypoint?.label ?? ''}`
                : activeQuest.waypoint?.label ?? activeQuest.senderName}
            </span>
            {activeQuest.waypoint && (
              <button
                type="button"
                tabIndex={-1}
                data-testid="quest-tracker-go-btn"
                title="Go directly to this objective"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onNavigateWaypoint();
                }}
                className="h-6 px-2 rounded border border-white/15 hover:border-[#d99b43] text-[10.5px] font-medium text-[#ece7dc] hover:text-white flex items-center gap-1 cursor-pointer whitespace-nowrap shrink-0"
                style={{ backgroundColor: 'rgba(22, 27, 36, 0.9)' }}
              >
                <Navigation className="w-2.5 h-2.5 text-[#d99b43]" />
                <span>Go</span>
              </button>
            )}
          </>
        )}
      </div>
    </section>
  );
};
