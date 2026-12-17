import React, { useState } from 'react';
import { Send } from 'lucide-react';
import type { SpectatorComment } from '../game/types';

export interface SpectatorCommentFeedProps {
  comments: SpectatorComment[];
  onPostComment?: (authorName: string, message: string) => void;
}

const ACCENT_INITIALS: Record<SpectatorComment['accent'], string> = {
  gold: 'border-[#F5C542]/60 bg-[#1B1609] text-[#F5C542]',
  emerald: 'border-[#2CEAA3]/60 bg-[#091D16] text-[#2CEAA3]',
  coral: 'border-[#FF4D2E]/60 bg-[#200C08] text-[#FF4D2E]',
  neutral: 'border-[#3A4154] bg-[#1A1E28] text-[#F7F7FA]',
};

export const SpectatorCommentFeed: React.FC<SpectatorCommentFeedProps> = ({
  comments,
  onPostComment,
}) => {
  const [draft, setDraft] = useState('');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draft.trim();
    if (!trimmed || !onPostComment) return;
    onPostComment('Viewer Preview', trimmed);
    setDraft('');
  };

  return (
    <section
      aria-label="Spectator-Only Comment Feed"
      data-testid="spectator-comment-feed"
      className="flex flex-col rounded-xl border border-[#262B38] bg-[#0F1117]/92 p-3.5"
    >
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <h3 className="font-display text-sm font-bold tracking-wider text-[#F7F7FA] uppercase">
          Spectator Feed
        </h3>
        <span className="font-mono text-[10px] text-[#9CA3B8]">
          Isolated from hot seat
        </span>
      </div>

      <div className="flex max-h-[240px] flex-col gap-2.5 overflow-y-auto pr-1">
        {comments.length === 0 ? (
          <p className="py-4 text-center font-mono text-xs text-[#9CA3B8]">
            No spectator comments yet.
          </p>
        ) : (
          comments.map((comment) => (
            <div
              key={comment.id}
              className="flex items-start gap-2.5 border-b border-[#202531] pb-2.5 last:border-b-0 last:pb-0"
            >
              <div
                className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-md border font-mono text-[10px] font-semibold ${ACCENT_INITIALS[comment.accent]}`}
              >
                {comment.initials}
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-[#F7F7FA]">
                    {comment.authorName}
                  </span>
                  <span className="font-mono text-[10px] text-[#6E758A] tabular-nums">
                    {comment.timestampLabel}
                  </span>
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-[#C7CCD9]">
                  {comment.message}
                </p>
              </div>
            </div>
          ))
        )}
      </div>

      {onPostComment && (
        <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2 border-t border-[#202531] pt-3">
          <label htmlFor="spectator-comment-input" className="sr-only">
            Add spectator comment
          </label>
          <input
            id="spectator-comment-input"
            type="text"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="Share a public reaction..."
            maxLength={160}
            className="min-w-0 flex-1 rounded-lg border border-[#2B3140] bg-[#0B0D12] px-3 py-2 text-xs text-[#F7F7FA] placeholder-[#6E758A] focus:border-[#F5C542] focus:outline-none"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            aria-label="Send spectator comment"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[#F5C542]/60 bg-[#F5C542]/12 text-[#F5C542] transition-colors hover:bg-[#F5C542]/20 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F5C542]"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </form>
      )}
    </section>
  );
};
