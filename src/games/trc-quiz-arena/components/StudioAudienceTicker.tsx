import React, { useEffect, useRef, useState } from 'react';
import { ChevronDown, ChevronUp, EyeOff, MessageSquare } from 'lucide-react';
import type {
  AudienceAccentTone,
  AudienceChatMessage,
} from '../engine/audienceChat';

interface StudioAudienceTickerProps {
  messages: AudienceChatMessage[];
  visible: boolean;
  onToggleVisible: () => void;
}

const TONE_STYLES: Record<
  AudienceAccentTone,
  { border: string; tagText: string; handleText: string }
> = {
  gold: {
    border: 'border-l-[#F5B731]',
    tagText: 'text-[#FDE68A]',
    handleText: 'text-[#F5B731]',
  },
  emerald: {
    border: 'border-l-emerald-400',
    tagText: 'text-emerald-300',
    handleText: 'text-emerald-300',
  },
  coral: {
    border: 'border-l-[#F97360]',
    tagText: 'text-[#FCA5A5]',
    handleText: 'text-[#F97360]',
  },
  sky: {
    border: 'border-l-sky-400',
    tagText: 'text-sky-300',
    handleText: 'text-sky-300',
  },
  violet: {
    border: 'border-l-violet-400',
    tagText: 'text-violet-300',
    handleText: 'text-violet-300',
  },
  slate: {
    border: 'border-l-slate-400',
    tagText: 'text-slate-300',
    handleText: 'text-slate-300',
  },
};

export const StudioAudienceTicker: React.FC<StudioAudienceTickerProps> = ({
  messages,
  visible,
  onToggleVisible,
}) => {
  const [expanded, setExpanded] = useState(false);
  const feedScrollRef = useRef<HTMLDivElement | null>(null);

  const latest = messages.length > 0 ? messages[messages.length - 1] : null;
  const recentMessages = messages.slice(-6);

  useEffect(() => {
    if (expanded && feedScrollRef.current) {
      feedScrollRef.current.scrollTop = feedScrollRef.current.scrollHeight;
    }
  }, [expanded, messages.length]);

  if (!visible) {
    return (
      <div className="fixed bottom-3 right-3 z-30 pointer-events-auto">
        <button
          type="button"
          data-testid="audience-chat-restore-btn"
          onClick={onToggleVisible}
          aria-label="Show simulated studio audience chat ticker"
          className="trc-btn-ghost inline-flex items-center gap-2 min-h-[40px] rounded-xl border border-sky-400/50 bg-[#08102A]/95 px-3.5 text-xs font-bold text-slate-100 shadow-[0_10px_28px_rgba(2,5,18,0.65)] cursor-pointer"
        >
          <MessageSquare className="w-4 h-4 text-[#F5B731]" aria-hidden="true" />
          <span>Studio Chat</span>
        </button>
      </div>
    );
  }

  const latestTone = latest ? TONE_STYLES[latest.accentTone] : TONE_STYLES.sky;

  return (
    <aside
      aria-label="Simulated studio audience chat ticker"
      data-testid="audience-chat-ticker"
      className="fixed inset-x-0 bottom-0 z-30 pointer-events-none px-2.5 pb-2 sm:px-4 sm:pb-3"
    >
      <div className="mx-auto w-full max-w-6xl pointer-events-auto">
        {/* Expandable Live Stream Drawer */}
        {expanded && recentMessages.length > 0 && (
          <div
            data-testid="audience-chat-drawer"
            className="mb-2 ml-auto w-full sm:max-w-md rounded-xl border border-slate-600/90 bg-[#070E27] shadow-[0_22px_54px_rgba(2,5,18,0.92)] overflow-hidden trc-panel-enter"
          >
            <div className="flex items-center justify-between gap-2 border-b border-slate-700/80 px-3.5 py-2.5 bg-[#0D183F]">
              <div className="flex items-center gap-2 text-xs font-bold text-white">
                <MessageSquare className="w-3.5 h-3.5 text-[#F5B731]" aria-hidden="true" />
                <span>Studio Audience Chat</span>
                <span className="text-[11px] font-medium text-slate-300">
                  · Simulated crowd
                </span>
              </div>
              <button
                type="button"
                onClick={() => setExpanded(false)}
                className="text-xs font-bold text-sky-300 hover:text-sky-200 cursor-pointer px-1.5 py-0.5"
              >
                Minimize
              </button>
            </div>

            <div
              ref={feedScrollRef}
              className="max-h-[210px] overflow-y-auto divide-y divide-slate-800 bg-[#070E27] px-3 py-1.5 space-y-1"
            >
              {recentMessages.map((msg) => {
                const tone = TONE_STYLES[msg.accentTone];
                return (
                  <div
                    key={msg.id}
                    data-testid="audience-chat-message"
                    className={`border-l-2 ${tone.border} pl-2.5 py-1.5 text-xs leading-snug`}
                  >
                    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span className={`font-extrabold ${tone.handleText}`}>
                        {msg.handle}
                      </span>
                      <span className="text-[11px] text-slate-400">
                        {msg.seatLabel}
                      </span>
                      <span
                        className={`trc-mono text-[10px] font-extrabold uppercase tracking-wider ${tone.tagText}`}
                      >
                        · {msg.tagLabel}
                      </span>
                    </div>
                    <p className="mt-0.5 text-slate-100">{msg.text}</p>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Compact Broadcast Lower-Third Ticker Bar (<= 52px tall on mobile) */}
        <div
          className={`flex items-center gap-2 sm:gap-3 rounded-xl border border-slate-600/90 border-l-4 ${latestTone.border} bg-[#070E27] px-2.5 py-1.5 sm:px-3.5 sm:py-2 shadow-[0_16px_40px_rgba(2,5,18,0.88)]`}
        >
          {/* Left Studio Identity */}
          <div className="hidden sm:flex items-center gap-1.5 shrink-0 pr-2 border-r border-white/10">
            <MessageSquare className="w-3.5 h-3.5 text-[#F5B731]" aria-hidden="true" />
            <div className="leading-none">
              <div className="text-[10px] font-black uppercase tracking-[0.14em] text-[#FDE68A]">
                Studio Chat
              </div>
              <div className="text-[10px] text-slate-400 mt-0.5">
                Simulated Crowd
              </div>
            </div>
          </div>

          {/* Active Live Message Line */}
          <div
            aria-live="polite"
            data-testid="audience-chat-latest"
            className="min-w-0 flex-1 overflow-hidden"
          >
            {latest ? (
              <div
                key={latest.id}
                className="trc-ticker-enter flex items-baseline gap-1.5 sm:gap-2 text-xs sm:text-[13px] leading-snug"
              >
                <span
                  className={`shrink-0 font-extrabold ${latestTone.handleText}`}
                >
                  {latest.handle}
                </span>
                <span
                  className={`hidden md:inline shrink-0 trc-mono text-[10px] font-extrabold uppercase tracking-wider ${latestTone.tagText}`}
                >
                  {latest.tagLabel} ·
                </span>
                <span className="truncate text-slate-100 font-medium">
                  {latest.text}
                </span>
              </div>
            ) : (
              <span className="text-xs text-slate-400">
                Studio audience standing by for the next question…
              </span>
            )}
          </div>

          {/* Right Expand & Hide Controls */}
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-testid="audience-chat-expand-btn"
              onClick={() => setExpanded((prev) => !prev)}
              aria-expanded={expanded}
              aria-label={
                expanded ? 'Collapse audience chat stream' : 'Expand audience chat stream'
              }
              className="inline-flex h-9 min-w-[36px] items-center justify-center gap-1 rounded-lg border border-slate-700/80 bg-[#0E183C] px-2 text-[11px] font-bold text-slate-200 hover:border-sky-400 hover:text-white cursor-pointer"
            >
              {expanded ? (
                <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
              ) : (
                <ChevronUp className="w-3.5 h-3.5" aria-hidden="true" />
              )}
              <span className="hidden sm:inline">{expanded ? 'Less' : 'Feed'}</span>
            </button>

            <button
              type="button"
              data-testid="audience-chat-toggle-btn"
              onClick={onToggleVisible}
              aria-label="Hide simulated studio audience chat ticker"
              className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700/80 bg-[#0E183C] text-slate-300 hover:border-[#F5B731] hover:text-white cursor-pointer"
            >
              <EyeOff className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </aside>
  );
};
