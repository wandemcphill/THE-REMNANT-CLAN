"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { EmptyState, LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";
import { pcApi } from "./api";
import { Field, INPUT_CLASS, Panel, PriceTag, SELECT_CLASS, type ScreenProps } from "./ui";

interface TournamentRow {
  id: string;
  name: string;
  format: "single_elimination" | "round_robin";
  maxEntries: number;
  status: string;
  edition: string;
  visibility: "public" | "private";
}

const FORMAT_LABEL = { single_elimination: "Single elimination", round_robin: "Round robin" } as const;

export function TournamentsScreen({ config, paid, refreshConfig, go }: ScreenProps) {
  const [rows, setRows] = useState<TournamentRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [name, setName] = useState("Clan Cup");
  const [description, setDescription] = useState("");
  const [format, setFormat] = useState<"single_elimination" | "round_robin">(config.tournamentFormats[0] ?? "single_elimination");
  const [size, setSize] = useState(config.tournamentSizes[0] ?? 4);
  const [visibility, setVisibility] = useState<"public" | "private">("public");
  const [penalties, setPenalties] = useState(config.penaltiesPerTeamDefault);
  const [code, setCode] = useState("");

  const load = useCallback(async () => {
    const r = await pcApi<{ tournaments: TournamentRow[] }>("/tournaments");
    if (r.ok) setRows(r.data.tournaments);
    else setError(r.error);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const quote = config.quotes.tournament;

  const create = () =>
    paid.request<{ tournament: { id: string } }>({
      category: "tournament_creation",
      title: `Create tournament "${name.trim()}"`,
      description: `${FORMAT_LABEL[format]} for ${size} players, ${penalties} penalties per match. The fee is a one-time hosting fee paid by you. There are no entry fees and no prize pool.`,
      amount: quote.amount,
      pricingVersion: quote.pricingVersion,
      run: (p) =>
        pcApi("/tournaments", {
          method: "POST",
          body: { ...p, name, description, format, maxEntries: size, visibility, penaltiesPerTeam: penalties, organiserPlays: true },
        }),
      onSuccess: (res) => {
        refreshConfig();
        go(`/penalty-clash/tournaments/${res.tournament.id}`);
      },
    });

  const joinByCode = async () => {
    setNote(null);
    const r = await pcApi<{ tournament: { id: string } }>("/tournaments/join", { method: "POST", body: { code } });
    if (!r.ok) return setNote(r.error);
    go(`/penalty-clash/tournaments/${r.data.tournament.id}`);
  };

  if (error) return <StatusBanner tone="error" title="Tournaments unavailable" message={error} />;
  if (!rows) return <LoadingSkeleton rows={4} className="rounded-2xl" />;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {note ? <div className="lg:col-span-2"><StatusBanner tone="error" message={note} /></div> : null}
      {paid.error ? <div className="lg:col-span-2"><StatusBanner tone="error" message={paid.error} /></div> : null}

      <Panel title="Organise a tournament" subtitle="Brackets or round robin with trophies for the champion. Entry is free for players." aside={<PriceTag quote={quote} />}>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <Field label="Name"><input className={INPUT_CLASS} value={name} maxLength={48} onChange={(e) => setName(e.target.value)} /></Field>
          </div>
          <div className="col-span-2">
            <Field label="Description (optional)"><input className={INPUT_CLASS} value={description} maxLength={200} onChange={(e) => setDescription(e.target.value)} /></Field>
          </div>
          <Field label="Format">
            <select className={SELECT_CLASS} value={format} onChange={(e) => setFormat(e.target.value as typeof format)}>
              {config.tournamentFormats.map((f) => (
                <option key={f} value={f}>{FORMAT_LABEL[f]}</option>
              ))}
            </select>
          </Field>
          <Field label="Players">
            <select className={SELECT_CLASS} value={size} onChange={(e) => setSize(Number(e.target.value))}>
              {config.tournamentSizes.map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </Field>
          <Field label="Visibility">
            <select className={SELECT_CLASS} value={visibility} onChange={(e) => setVisibility(e.target.value as typeof visibility)}>
              <option value="public">Public</option>
              <option value="private">Private (join code)</option>
            </select>
          </Field>
          <Field label="Penalties each">
            <select className={SELECT_CLASS} value={penalties} onChange={(e) => setPenalties(Number(e.target.value))}>
              {[1, 3, 5, 7].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </Field>
        </div>
        <button type="button" onClick={create} disabled={paid.busy || name.trim().length < 3} className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-5 text-xs disabled:opacity-50">
          {quote.amount > 0 ? "Review and create" : "Create tournament"}
        </button>
      </Panel>

      <div className="space-y-4">
        <Panel title="Join with a code">
          <div className="flex gap-2">
            <input className={INPUT_CLASS} value={code} placeholder="Join code" maxLength={12} onChange={(e) => setCode(e.target.value.toUpperCase())} aria-label="Tournament join code" />
            <button type="button" disabled={code.length < 4} onClick={() => void joinByCode()} className="trc-btn-quiet inline-flex min-h-11 items-center px-4 text-xs disabled:opacity-50">Join</button>
          </div>
        </Panel>
        <Panel title="Open and recent tournaments">
          {rows.length === 0 ? (
            <EmptyState variant="inline" eyebrow="Tournaments" title="Nothing running yet" description="Create the first one." />
          ) : (
            <ul className="trc-hairline-list text-sm">
              {rows.map((t) => (
                <li key={t.id} className="trc-hairline-item flex items-center justify-between gap-2 px-2 py-2.5">
                  <span>
                    <strong className="text-[var(--trc-ink)]">{t.name}</strong>
                    <span className="block text-xs text-[var(--trc-ink-muted)]">{FORMAT_LABEL[t.format]}, {t.maxEntries} players, {t.edition}</span>
                  </span>
                  <Link href={`/penalty-clash/tournaments/${t.id}`} className="text-xs font-semibold text-[var(--trc-flame)]">{t.status.replace("_", " ")}</Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
