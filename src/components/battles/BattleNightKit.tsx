"use client";

import { useState } from "react";
import { RegistrationPromptModal } from "@/components/auth/RegistrationPromptModal";
import { formatWat } from "@/lib/presentation";
import { voteTotalLabel } from "@/lib/clan-desk";
import { EmptyState } from "@/components/ui/StatePrimitives";

interface KitQuestion {
  id: string;
  by: string;
  text: string;
}

export function BattleNightKit({
  isRegistered,
  title,
  whenIso,
  flyerUrl,
  voteTotal,
}: {
  isRegistered: boolean;
  title: string;
  whenIso: string | null;
  flyerUrl: string | null;
  voteTotal: number;
}) {
  const [questions, setQuestions] = useState<KitQuestion[]>([]);
  const [draft, setDraft] = useState("");
  const [prompt, setPrompt] = useState(false);
  const when = formatWat(whenIso);

  return (
    <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4" data-battle-kit="night">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="trc-eyebrow">Battle night kit</p>
          <h2 className="mt-1 font-display text-xl font-bold text-[var(--trc-ink)]">{title}</h2>
          {when && <p className="mt-0.5 text-sm text-[var(--trc-ink-muted)]">{when}</p>}
        </div>
        <p className="text-xs font-bold uppercase tracking-wider text-[var(--trc-flame)] tabular-nums" data-vote-total="plain">
          {voteTotalLabel(voteTotal)}
        </p>
      </div>
      {flyerUrl ? (
        <div className="overflow-hidden rounded-2xl border border-white/10 bg-[#121417]">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={flyerUrl} alt={title} className="max-h-72 w-full object-cover object-top" />
        </div>
      ) : (
        <div
          data-surface="dark"
          className="rounded-2xl border border-white/10 bg-[#121417] trc-texture-studio px-5 py-6 text-center"
        >
          <p className="text-[10px] font-extrabold uppercase tracking-[0.16em] text-[#2CEAA3]">
            Official Event Flyer · Coming Soon
          </p>
          <p className="mt-1.5 text-xs text-zinc-400">
            Host artwork will appear here ahead of go-live broadcast.
          </p>
        </div>
      )}
      <div>
        <h3 className="text-sm font-bold text-[var(--trc-ink)]">Q&amp;A thread</h3>
        {questions.length === 0 ? (
          <div className="mt-2">
            <EmptyState variant="inline" title="No question yet. Ask one for the night." />
          </div>
        ) : (
          <ul className="mt-2 trc-hairline-list">
            {questions.map((question) => (
              <li key={question.id} className="py-2 text-sm text-[var(--trc-ink-soft)]">
                <span className="font-semibold text-[var(--trc-flame)]">@{question.by}</span> {question.text}
              </li>
            ))}
          </ul>
        )}
        <form
          className="mt-3 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (!isRegistered) {
              setPrompt(true);
              return;
            }
            if (!draft.trim()) return;
            setQuestions((prev) => [
              ...prev,
              { id: `${prev.length}`, by: "you", text: draft.trim() },
            ]);
            setDraft("");
          }}
        >
          <input
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Ask the battle"
            className="trc-field flex-1"
          />
          <button type="submit" className="trc-gold-btn rounded-xl px-3 py-2 text-sm">
            Ask
          </button>
        </form>
      </div>
      <RegistrationPromptModal
        open={prompt}
        onClose={() => setPrompt(false)}
        reason="join the battle Q&A"
      />
    </section>
  );
}
