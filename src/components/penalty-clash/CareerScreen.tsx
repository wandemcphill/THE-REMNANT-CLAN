"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { EmptyState, LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";
import { pcApi, type PcQuoteView } from "./api";
import { Field, Panel, PriceTag, SELECT_CLASS, type ScreenProps } from "./ui";

interface CareerOverview {
  quote: PcQuoteView;
  targetAttempts: number;
  identity: { shooter: { displayName: string }; goalkeeper: { displayName: string } } | null;
  sessions: {
    id: string;
    format: "shooter" | "goalkeeper" | "complete";
    status: "active" | "completed" | "abandoned";
    targetAttempts: number;
    goals: number;
    saves: number;
    arenaMatchId: string;
    startedAt: string;
  }[];
}

const FORMAT_LABEL = { shooter: "Shooter", goalkeeper: "Goalkeeper", complete: "Complete" } as const;

export function CareerScreen({ config, paid, refreshConfig, go }: ScreenProps) {
  const [data, setData] = useState<CareerOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [format, setFormat] = useState<"shooter" | "goalkeeper" | "complete">("shooter");
  const [difficulty, setDifficulty] = useState("normal");
  const [message, setMessage] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await pcApi<CareerOverview>("/career");
    if (r.ok) setData(r.data);
    else setError(r.error);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const saveIdentity = async () => {
    setMessage(null);
    const r = await pcApi("/career/identity", { method: "PUT", body: {} });
    setMessage(r.ok ? "Career identity set from your saved team's lead shooter and goalkeeper." : r.error);
    void load();
  };

  if (error) return <StatusBanner tone="error" title="Career unavailable" message={error} />;
  if (!data) return <LoadingSkeleton rows={4} className="rounded-2xl" />;

  const quote = data.quote ?? config.quotes.career;
  const active = data.sessions.find((s) => s.status === "active");

  const startPaid = () =>
    paid.request<{ sessionId: string; matchId: string }>({
      category: "career_access",
      title: `Career session (${FORMAT_LABEL[format]})`,
      description: `${data.targetAttempts} scored attempts against a ${difficulty} computer opponent. ${
        quote.careerModel === "season_pass" ? "Includes unlimited sessions for the pass window." : "One paid session."
      }`,
      amount: quote.amount,
      pricingVersion: quote.pricingVersion,
      run: (p) => pcApi("/career", { method: "POST", body: { ...p, format, difficulty } }),
      onSuccess: (res) => {
        refreshConfig();
        go(`/penalty-clash/matches/${res.matchId}`);
      },
    });

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {message ? <div className="lg:col-span-2"><StatusBanner tone="info" message={message} /></div> : null}
      {paid.error && !message ? <div className="lg:col-span-2"><StatusBanner tone="error" message={paid.error} /></div> : null}

      <Panel title="Start a session" subtitle="Career is a paid, rated-for-yourself challenge mode. It never feeds ranked ratings or public leaderboards." aside={<PriceTag quote={quote} />}>
        {active ? (
          <div className="space-y-2">
            <StatusBanner tone="info" message="You already have a session in progress." />
            <Link href={`/penalty-clash/matches/${active.arenaMatchId}`} className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-5 text-xs">
              Resume session ({active.goals} goals, {active.saves} saves)
            </Link>
          </div>
        ) : null}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Format">
            <select className={SELECT_CLASS} value={format} onChange={(e) => setFormat(e.target.value as typeof format)}>
              <option value="shooter">Shooter</option>
              <option value="goalkeeper">Goalkeeper</option>
              <option value="complete">Complete (both)</option>
            </select>
          </Field>
          <Field label="Opponent">
            <select className={SELECT_CLASS} value={difficulty} onChange={(e) => setDifficulty(e.target.value)}>
              <option value="easy">Easy</option>
              <option value="normal">Normal</option>
              <option value="hard">Hard</option>
              <option value="elite">Elite</option>
            </select>
          </Field>
        </div>
        <button type="button" onClick={startPaid} disabled={paid.busy || Boolean(active)} className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-5 text-xs disabled:opacity-50">
          {quote.amount > 0 ? "Review and start" : "Start session"}
        </button>
        <div className="border-t border-white/10 pt-3">
          <p className="mb-2 text-xs text-[var(--trc-ink-muted)]">
            Career identity: {data.identity ? `${data.identity.shooter.displayName} / ${data.identity.goalkeeper.displayName}` : "not set (your team's lead shooter and goalkeeper are used)"}
          </p>
          <button type="button" onClick={() => void saveIdentity()} className="trc-btn-quiet inline-flex min-h-10 items-center px-3 text-xs">
            Set from my saved team
          </button>
        </div>
      </Panel>

      <Panel title="Session history">
        {data.sessions.length === 0 ? (
          <EmptyState variant="inline" eyebrow="Career" title="No sessions yet" description="Start your first session to build a career record." />
        ) : (
          <ul className="trc-hairline-list text-sm">
            {data.sessions.map((s) => (
              <li key={s.id} className="trc-hairline-item flex flex-wrap items-center justify-between gap-2 px-2 py-2.5">
                <span className="font-semibold text-[var(--trc-ink)]">{FORMAT_LABEL[s.format]}</span>
                <span className="text-xs text-[var(--trc-ink-muted)]">
                  {s.goals} goals, {s.saves} saves, {s.targetAttempts} attempts
                </span>
                <span className={`rounded-full px-2 py-0.5 text-[11px] ${s.status === "active" ? "bg-amber-400/20 text-amber-200" : "bg-white/10 text-zinc-300"}`}>{s.status}</span>
                {s.status === "active" ? (
                  <Link href={`/penalty-clash/matches/${s.arenaMatchId}`} className="text-xs font-semibold text-[var(--trc-flame)]">
                    Resume
                  </Link>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}
