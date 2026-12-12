"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { RegistrationPromptModal } from "@/components/auth/RegistrationPromptModal";
import { formatWat } from "@/lib/presentation";
import { voteTotalLabel } from "@/lib/clan-desk";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";

interface KitQuestion {
  id: string;
  author_label: string;
  question_body: string;
  staff_answer?: string | null;
  created_at?: string;
}

export function BattleNightKit({
  eventId,
  isRegistered,
  title,
  whenIso,
  flyerUrl,
  voteTotal,
}: {
  eventId?: string | null;
  isRegistered: boolean;
  title: string;
  whenIso: string | null;
  flyerUrl: string | null;
  voteTotal: number;
}) {
  const [resolvedEventId, setResolvedEventId] = useState<string | null>(eventId ?? null);
  const [questions, setQuestions] = useState<KitQuestion[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [prompt, setPrompt] = useState(false);
  const when = formatWat(whenIso);

  // Resolve target event ID (prefer explicit prop, otherwise match title/latest active event)
  useEffect(() => {
    let cancelled = false;
    const supabase = createClient();

    void (async () => {
      try {
        let targetId = eventId ?? null;
        if (!targetId) {
          const { data: ev } = await supabase
            .from("box_events")
            .select("id")
            .eq("title", title)
            .order("created_at", { ascending: false })
            .limit(1)
            .maybeSingle();
          targetId = ev?.id ?? null;
        }
        if (cancelled) return;
        setResolvedEventId(targetId);
        if (!targetId) return;

        const { data: rows } = await supabase
          .from("trc_box_event_questions")
          .select("id, author_label, question_body, staff_answer, created_at")
          .eq("event_id", targetId)
          .order("created_at", { ascending: false })
          .limit(30);

        if (!cancelled && Array.isArray(rows)) {
          setQuestions(rows as KitQuestion[]);
        }
      } catch {
        // Non-blocking initial load
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [eventId, title]);

  async function handleAsk(event: React.FormEvent) {
    event.preventDefault();
    if (!isRegistered) {
      setPrompt(true);
      return;
    }
    const clean = draft.trim();
    if (clean.length < 2 || busy) return;
    if (!resolvedEventId) {
      setErrorMsg("No active battle event found for Q&A right now.");
      return;
    }

    setBusy(true);
    setErrorMsg(null);
    const supabase = createClient();
    try {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        setPrompt(true);
        return;
      }
      const { data: prof } = await supabase
        .from("profiles")
        .select("username, display_name")
        .eq("id", user.id)
        .maybeSingle();

      const label = prof?.username || prof?.display_name || "member";
      const { data: inserted, error } = await supabase
        .from("trc_box_event_questions")
        .insert({
          event_id: resolvedEventId,
          user_id: user.id,
          author_label: label,
          question_body: clean,
        })
        .select("id, author_label, question_body, staff_answer, created_at")
        .single();

      if (error) {
        setErrorMsg(error.message);
        return;
      }

      if (inserted) {
        setQuestions((prev) => [inserted as KitQuestion, ...prev]);
        setDraft("");
      }
    } catch {
      setErrorMsg("Network error posting your battle question.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="trc-sheet rounded-2xl p-5 sm:p-6 space-y-4" data-battle-kit="night">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="trc-eyebrow">Battle night kit</p>
          <h2 className="mt-1 font-display text-xl font-bold text-[var(--trc-ink)]">{title}</h2>
          {when && <p className="mt-0.5 text-sm text-[var(--trc-ink-muted)]">{when}</p>}
        </div>
        <p
          className="text-xs font-bold uppercase tracking-wider text-[var(--trc-flame)] tabular-nums"
          data-vote-total="plain"
        >
          {voteTotalLabel(voteTotal)}
        </p>
      </div>
      {flyerUrl ? (
        <div
          data-surface="dark"
          className="overflow-hidden rounded-2xl border border-[var(--trc-border)] bg-[#121417]"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={flyerUrl}
            alt={title}
            loading="lazy"
            className="max-h-72 w-full object-cover object-top"
          />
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
        <h3 className="text-sm font-bold text-[var(--trc-ink)]">Live Battle Q&amp;A Thread</h3>
        {errorMsg ? (
          <div className="mt-2">
            <StatusBanner tone="error" message={errorMsg} />
          </div>
        ) : null}
        {questions.length === 0 ? (
          <div className="mt-2">
            <EmptyState variant="inline" title="No question yet. Ask one for the night." />
          </div>
        ) : (
          <ul className="mt-2 trc-hairline-list">
            {questions.map((question) => (
              <li key={question.id} className="py-2 text-sm text-[var(--trc-ink-soft)] space-y-1">
                <div>
                  <span className="font-semibold text-[var(--trc-flame)]">
                    @{question.author_label}
                  </span>{" "}
                  {question.question_body}
                </div>
                {question.staff_answer ? (
                  <p className="text-xs text-[var(--trc-mint)] pl-3 border-l-2 border-[var(--trc-mint)]/50">
                    Host Reply: {question.staff_answer}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        <form className="mt-3 flex gap-2" onSubmit={(e) => void handleAsk(e)}>
          <input
            value={draft}
            maxLength={320}
            onChange={(event) => setDraft(event.target.value)}
            placeholder="Ask the battle"
            aria-label="Ask a battle question"
            className="trc-field flex-1"
          />
          <button
            type="submit"
            disabled={busy || draft.trim().length < 2}
            className="trc-gold-btn rounded-xl px-4 py-2 text-sm cursor-pointer disabled:opacity-50"
          >
            {busy ? "Posting..." : "Ask"}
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
