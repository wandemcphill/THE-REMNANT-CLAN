"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { RulesetId } from "@/lib/games/ludo/types";
import type { PublicConfig } from "@/lib/ludo/client/api";
import { planBracket } from "@/lib/ludo/bracket";
import type { TournamentRecord, TournamentSize } from "@/lib/ludo/types";
import { Card, ErrorNote, RulesetPicker, Segmented, api, feeLine, formatDate, rulesetLabel } from "./shared";

function defaultFinalSize(size: number): number {
  return size === 16 ? 4 : size === 36 ? 3 : 2;
}

function validFinalSizes(size: number, tableSize: number, qualifiersPerTable: number): number[] {
  return [2, 3, 4].filter((finalSize) => {
    try {
      planBracket(size as TournamentSize, tableSize, qualifiersPerTable, finalSize);
      return true;
    } catch {
      return false;
    }
  });
}
function localInputValue(ms: number): string {
  const d = new Date(ms - new Date().getTimezoneOffset() * 60000);
  return d.toISOString().slice(0, 16);
}

/** Tournaments of 8, 16, 32 or 36 players with at most four per table. Invited players enter free; the host pays the fee. */
export function TournamentsTab({ config }: { config: PublicConfig | null }) {
  const router = useRouter();
  const sizes = config?.tournamentSizes?.length ? config.tournamentSizes : [8, 16, 32, 36];
  const [mine, setMine] = useState<TournamentRecord[]>([]);
  const [invites, setInvites] = useState<Array<{ tournament: TournamentRecord; organiserName: string }>>([]);
  const [name, setName] = useState("");
  const [ruleset, setRuleset] = useState<RulesetId>("naija");
  const [size, setSize] = useState<number>(sizes[0] ?? 8);
  const [tableSize, setTableSize] = useState<number>(4);
  const [qualifiersPerTable, setQualifiersPerTable] = useState<number>(1);
  const [finalTableSize, setFinalTableSize] = useState<number>(defaultFinalSize(sizes[0] ?? 8));
  const [startsAt, setStartsAt] = useState(() => localInputValue(Date.now() + 3_600_000));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api.myTournaments();
    if (r.ok) {
      setMine(r.tournaments);
      setInvites(r.invites);
    }
  }, []);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 10_000);
    return () => window.clearInterval(id);
  }, [load]);

  const create = async () => {
    setBusy(true);
    setError(null);
    const r = await api.createTournament({ name, rulesetId: ruleset, size, startsAtMs: new Date(startsAt).getTime(), tableSize, qualifiersPerTable, finalTableSize });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.push(`/ludo/tournament/${encodeURIComponent(r.view.tournament.id)}`);
  };

  const respond = async (t: TournamentRecord, accept: boolean) => {
    setError(null);
    const r = await api.tournamentAction(t.id, "respond", { accept });
    if (!r.ok) return setError(r.error);
    if (accept) router.push(`/ludo/tournament/${encodeURIComponent(t.id)}`);
    else void load();
  };

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title="Host a tournament">
        <ErrorNote message={error} />
        <label className="block text-sm">
          <span className="text-xs text-[var(--trc-ink-muted)]">Tournament name</span>
          <input className="trc-field mt-1 w-full" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Lekki Open" />
        </label>
        <RulesetPicker value={ruleset} onChange={setRuleset} config={config} />
        <Segmented
          label="Entrants"
          value={size}
          options={sizes.map((n) => ({ id: n, label: `${n} players` }))}
          onChange={(next) => {
            setSize(next);
            const valid = validFinalSizes(next, tableSize, qualifiersPerTable);
            const preferred = defaultFinalSize(next);
            setFinalTableSize((current) => valid.includes(current) ? current : valid.includes(preferred) ? preferred : valid[0] ?? 2);
          }}
        />
        <Segmented
          label="Players per table"
          value={tableSize}
          options={validFinalSizes(size, tableSize, qualifiersPerTable).map((n) => ({ id: n, label: `${n} players` }))}
          onChange={(next) => {
            const nextQualifiers = Math.min(qualifiersPerTable, next - 1);
            setTableSize(next);
            setQualifiersPerTable(nextQualifiers);
            const valid = validFinalSizes(size, next, nextQualifiers);
            const preferred = defaultFinalSize(size);
            setFinalTableSize((current) => valid.includes(current) ? current : valid.includes(preferred) ? preferred : valid[0] ?? 2);
          }}
        />
        <Segmented
          label="Qualifiers from each table"
          value={qualifiersPerTable}
          options={Array.from({ length: tableSize - 1 }, (_, i) => ({ id: i + 1, label: `${i + 1} advance` }))}
          onChange={(next) => {
            setQualifiersPerTable(next);
            const valid = validFinalSizes(size, tableSize, next);
            const preferred = defaultFinalSize(size);
            setFinalTableSize((current) => valid.includes(current) ? current : valid.includes(preferred) ? preferred : valid[0] ?? 2);
          }}
        />
        <Segmented
          label="Final table size"
          value={finalTableSize}
          options={[2, 3, 4].map((n) => ({ id: n, label: `${n} players` }))}
          onChange={setFinalTableSize}
        />
        <label className="block text-sm">
          <span className="text-xs text-[var(--trc-ink-muted)]">Starts at</span>
          <input type="datetime-local" className="trc-field mt-1 w-full" value={startsAt} onChange={(e) => setStartsAt(e.target.value)} />
        </label>
        <p className="text-xs text-[var(--trc-ink-muted)]">The server runs the bracket and verifies finishing places. If an odd number remains, a player may receive an automatic bye. No wagering between players.</p>
        <p className="text-xs text-[var(--trc-ink-muted)]">{feeLine(config, config?.tournamentFeeTrc, size, "Tournament")}</p>
        <button type="button" className="trc-gold-btn min-h-11 rounded-xl px-5 text-sm font-bold" onClick={create} disabled={busy || name.trim().length === 0}>
          Create tournament
        </button>
      </Card>

      <div className="space-y-5">
        {invites.length > 0 ? (
          <Card title="Invitations">
            <ul className="space-y-2">
              {invites.map(({ tournament: t, organiserName }) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/20 p-3 text-sm">
                  <span>
                    <strong>{t.name}</strong>
                    <span className="block text-xs text-[var(--trc-ink-muted)]">
                      {rulesetLabel(t.rulesetId)} · {t.size} players · from {organiserName} · {formatDate(t.startsAtMs)}
                    </span>
                  </span>
                  <span className="flex gap-2">
                    <button type="button" className="trc-gold-btn min-h-9 rounded-xl px-3 text-xs font-bold" onClick={() => respond(t, true)}>
                      Accept (free)
                    </button>
                    <button type="button" className="trc-btn-quiet min-h-9 rounded-xl px-3 text-xs" onClick={() => respond(t, false)}>
                      Decline
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
        <Card title="My tournaments">
          {mine.length === 0 ? (
            <p className="text-sm text-[var(--trc-ink-muted)]">You are not in any tournament yet.</p>
          ) : (
            <ul className="space-y-2">
              {mine.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/20 p-3 text-sm">
                  <span>
                    <strong>{t.name}</strong>
                    <span className="block text-xs text-[var(--trc-ink-muted)]">
                      {rulesetLabel(t.rulesetId)} · {t.size} players · {t.status} · {formatDate(t.startsAtMs)}
                    </span>
                  </span>
                  <Link href={`/ludo/tournament/${encodeURIComponent(t.id)}`} className="trc-btn-primary inline-flex min-h-9 items-center rounded-xl px-3 text-xs font-bold">
                    Open
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
