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
    <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4" data-battle-kit="night">
      <div>
        <p className="trc-eyebrow">Battle night kit</p>
        <h2 className="mt-1 font-display text-xl font-bold text-white">{title}</h2>
        {when && <p className="mt-1 text-sm text-zinc-300">{when}</p>}
      </div>
      <div className="overflow-hidden rounded-2xl border border-amber-400/30 bg-[#120e09]">
        {flyerUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={flyerUrl} alt="" className="max-h-72 w-full object-cover object-top" />
        ) : (
          <div className="px-6 py-10 text-center">
            <p className="trc-eyebrow">Flyer</p>
            <p className="mt-2 font-display text-2xl font-bold text-white">{title}</p>
            <p className="mt-2 text-sm text-zinc-300">{when || "Time to be announced"}</p>
          </div>
        )}
      </div>
      <p className="text-sm font-semibold text-white" data-vote-total="plain">
        {voteTotalLabel(voteTotal)}
      </p>
      <div>
        <h3 className="text-sm font-bold text-white">Q&A thread</h3>
        {questions.length === 0 ? (
          <div className="mt-2">
            <EmptyState title="No question yet. Ask one for the night." />
          </div>
        ) : (
          <ul className="mt-2 space-y-2">
            {questions.map((question) => (
              <li key={question.id} className="text-sm text-zinc-200">
                <span className="font-semibold text-amber-200">@{question.by}</span> {question.text}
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
