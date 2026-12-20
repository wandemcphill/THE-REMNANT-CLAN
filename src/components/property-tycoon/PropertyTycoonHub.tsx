"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Building2, Landmark, Trophy, Users } from "lucide-react";
import { TycoonApi } from "@/lib/property-tycoon/client/api";
import type { TournamentView } from "@/lib/property-tycoon/tournament-service";
import type { PublicRoomView } from "@/lib/property-tycoon/types";

const api = new TycoonApi();

const MODES = [
  { id: "FRIENDLY", label: "Friendly (no stake)", real: false },
  { id: "EQUAL_CAPITAL", label: "Equal Capital (stake)", real: true },
  { id: "CAPITALIST", label: "Capitalist (stake + top-ups)", real: true },
] as const;
const OBJECTIVES = [
  { id: "TIMED_CHAMPIONSHIP", label: "Timed championship" },
  { id: "BANKRUPTCY_CHAMPIONSHIP", label: "Bankruptcy championship" },
] as const;
const VISIBILITIES = [
  { id: "public", label: "Public" },
  { id: "private", label: "Private (join code)" },
  { id: "invite", label: "Invite only" },
] as const;

function destinationFor(room: PublicRoomView): string {
  return room.status === "in_progress" && room.matchId ? `/property-tycoon/${encodeURIComponent(room.matchId)}` : `/property-tycoon/room/${encodeURIComponent(room.id)}`;
}

function TournamentCard({ id, title, status, isAuthenticated }: { id: string; title: string; status: string; isAuthenticated: boolean }) {
  const [view, setView] = useState<TournamentView | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const router = useRouter();
  const load = useCallback(async () => {
    const r = await api.tournament(id);
    if (r.ok) setView(r.tournament);
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);

  const register = async () => {
    const r = await api.registerTournament(id);
    setMsg(r.ok ? "You are registered." : r.error);
    void load();
  };

  return (
    <li className="rounded-xl border border-white/10 bg-black/20 p-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-bold text-[var(--trc-ink)]">{title}</p>
          <p className="text-xs text-[var(--trc-ink-muted)]">
            {status} {view ? `· ${view.entrants}/${view.maxEntrants} entrants · round ${view.currentRound}` : ""}
          </p>
        </div>
        <div className="flex gap-2">
          {isAuthenticated && view && status === "registration" && !view.viewerRegistered ? (
            <button type="button" className="trc-gold-btn min-h-9 rounded-xl px-3 text-xs font-bold" onClick={register}>
              Register
            </button>
          ) : null}
          {view?.viewerRoomId ? (
            <button type="button" className="trc-btn-primary min-h-9 rounded-xl px-3 text-xs font-bold" onClick={() => router.push(`/property-tycoon/room/${encodeURIComponent(view.viewerRoomId as string)}`)}>
              Go to my table
            </button>
          ) : null}
        </div>
      </div>
      {msg ? <p className="mt-2 text-xs text-amber-300">{msg}</p> : null}
    </li>
  );
}

export function PropertyTycoonHub({
  isAuthenticated,
  initialEnabled,
  initialRealValue,
}: {
  isAuthenticated: boolean;
  initialEnabled: boolean;
  initialRealValue: boolean;
}) {
  const router = useRouter();
  const [enabled, setEnabled] = useState(initialEnabled);
  const [realValue, setRealValue] = useState(initialRealValue);
  const [rooms, setRooms] = useState<PublicRoomView[]>([]);
  const [tournaments, setTournaments] = useState<Array<{ id: string; title: string; status: string }>>([]);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ visibility: "public", mode: "FRIENDLY", objective: "TIMED_CHAMPIONSHIP", maxPlayers: 4, entryTrc: 0 });

  const refresh = useCallback(async () => {
    const cfg = await api.config();
    if (cfg.ok) {
      setEnabled(cfg.enabled);
      setRealValue(cfg.realValueEnabled);
    }
    if (cfg.ok && !cfg.enabled) return;
    const [r, t] = await Promise.all([api.listRooms(), api.listTournaments()]);
    if (r.ok) setRooms(r.rooms);
    if (t.ok) setTournaments(t.tournaments);
  }, []);

  useEffect(() => {
    void refresh();
    const id = window.setInterval(() => void refresh(), 10_000);
    return () => window.clearInterval(id);
  }, [refresh]);

  const guard = async (fn: () => Promise<{ ok: boolean; error?: string } | void>) => {
    setBusy(true);
    setError(null);
    try {
      const r = await fn();
      if (r && !r.ok) setError(r.error ?? "That did not work.");
    } finally {
      setBusy(false);
    }
  };

  const create = () =>
    guard(async () => {
      const stake = form.mode !== "FRIENDLY";
      const r = await api.createRoom({ ...form, entryTrc: stake ? form.entryTrc : 0 });
      if (r.ok) router.push(`/property-tycoon/room/${encodeURIComponent(r.room.id)}`);
      return r;
    });
  const joinCode = () =>
    guard(async () => {
      const r = await api.joinByCode(code.trim().toUpperCase());
      if (r.ok) router.push(destinationFor(r.room));
      return r;
    });
  const joinRoom = (room: PublicRoomView) =>
    guard(async () => {
      const r = await api.joinRoom(room.id);
      if (r.ok) router.push(destinationFor(r.room));
      return r;
    });

  if (!enabled) {
    return (
      <section className="trc-sheet space-y-2 rounded-2xl p-5">
        <h2 className="text-lg font-bold">Property Tycoon is not switched on yet</h2>
        <p className="text-sm text-[var(--trc-ink-muted)]">The game is deployed but disabled on this server (TRC_PROPERTY_TYCOON_ENABLED is off). Check back soon.</p>
      </section>
    );
  }

  return (
    <div className="space-y-5">
      <section className="trc-sheet grid gap-3 rounded-2xl p-4 sm:grid-cols-3 sm:p-5">
        <div className="flex items-start gap-3">
          <Building2 className="mt-0.5 h-5 w-5 text-amber-300" aria-hidden />
          <p className="text-sm text-[var(--trc-ink-muted)]">Buy, develop and trade Lagos plots across five building tiers. Dodge Omo Onile, Agbero toll gates and the police checkpoints.</p>
        </div>
        <div className="flex items-start gap-3">
          <Landmark className="mt-0.5 h-5 w-5 text-amber-300" aria-hidden />
          <p className="text-sm text-[var(--trc-ink-muted)]">Friendly rooms use no TRC Coin. {realValue ? "Stake modes are enabled on this server." : "Stake modes are currently switched off and cannot be selected."}</p>
        </div>
        <div className="flex items-start gap-3">
          <Users className="mt-0.5 h-5 w-5 text-amber-300" aria-hidden />
          <p className="text-sm text-[var(--trc-ink-muted)]">2-6 players per table. Spectators can watch public matches live and chat in their own channel.</p>
        </div>
      </section>

      {error ? (
        <p role="alert" className="rounded-xl border border-rose-400/40 bg-rose-500/10 p-3 text-sm text-rose-200">
          {error}
        </p>
      ) : null}

      <div className="grid gap-5 lg:grid-cols-2">
        <section className="trc-sheet space-y-3 rounded-2xl p-4 sm:p-5">
          <h2 className="text-base font-bold">Create a room</h2>
          {!isAuthenticated ? (
            <p className="text-sm text-[var(--trc-ink-muted)]">
              <Link href={`/auth?mode=login&next=${encodeURIComponent("/property-tycoon")}`} className="underline">
                Sign in
              </Link>{" "}
              to create or join a room. You can still watch public matches without an account.
            </p>
          ) : (
            <div className="space-y-2 text-sm">
              <label className="block">
                <span className="text-xs text-[var(--trc-ink-muted)]">Visibility</span>
                <select className="trc-field mt-1 w-full" value={form.visibility} onChange={(e) => setForm({ ...form, visibility: e.target.value })}>
                  {VISIBILITIES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs text-[var(--trc-ink-muted)]">Mode</span>
                <select className="trc-field mt-1 w-full" value={form.mode} onChange={(e) => setForm({ ...form, mode: e.target.value })}>
                  {MODES.map((m) => (
                    <option key={m.id} value={m.id} disabled={m.real && !realValue}>
                      {m.label}
                      {m.real && !realValue ? " - unavailable" : ""}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block">
                <span className="text-xs text-[var(--trc-ink-muted)]">Objective</span>
                <select className="trc-field mt-1 w-full" value={form.objective} onChange={(e) => setForm({ ...form, objective: e.target.value })}>
                  {OBJECTIVES.map((o) => (
                    <option key={o.id} value={o.id}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block">
                  <span className="text-xs text-[var(--trc-ink-muted)]">Max players</span>
                  <input type="number" min={2} max={6} className="trc-field mt-1 w-full" value={form.maxPlayers} onChange={(e) => setForm({ ...form, maxPlayers: Math.min(6, Math.max(2, Number(e.target.value) || 2)) })} />
                </label>
                <label className="block">
                  <span className="text-xs text-[var(--trc-ink-muted)]">Entry (TRC)</span>
                  <input
                    type="number"
                    min={0}
                    className="trc-field mt-1 w-full"
                    disabled={form.mode === "FRIENDLY" || !realValue}
                    value={form.mode === "FRIENDLY" ? 0 : form.entryTrc}
                    onChange={(e) => setForm({ ...form, entryTrc: Math.max(0, Math.floor(Number(e.target.value) || 0)) })}
                  />
                </label>
              </div>
              <button type="button" disabled={busy} className="trc-gold-btn inline-flex min-h-11 w-full items-center justify-center rounded-xl text-xs font-bold disabled:opacity-50" onClick={create}>
                Create room
              </button>
            </div>
          )}
        </section>

        <section className="trc-sheet space-y-3 rounded-2xl p-4 sm:p-5">
          <h2 className="text-base font-bold">Join with a code</h2>
          <div className="flex gap-2">
            <input className="trc-field min-h-11 flex-1 uppercase tracking-widest" placeholder="ABC123" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} aria-label="Room code" />
            <button type="button" disabled={busy || !isAuthenticated || code.trim().length < 4} className="trc-btn-primary min-h-11 rounded-xl px-4 text-xs font-bold disabled:opacity-50" onClick={joinCode}>
              Join
            </button>
          </div>

          <h2 className="pt-2 text-base font-bold">Open rooms</h2>
          {rooms.length === 0 ? (
            <p className="text-sm text-[var(--trc-ink-muted)]">No public rooms right now. Create one!</p>
          ) : (
            <ul className="space-y-2">
              {rooms.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/20 p-3 text-sm">
                  <div>
                    <p className="font-semibold">
                      {r.mode.replace("_", " ")} · {r.objective.replace(/_/g, " ").toLowerCase()}
                    </p>
                    <p className="text-xs text-[var(--trc-ink-muted)]">
                      {r.seats.length}/{r.maxPlayers} seated · {r.status === "in_progress" ? "in progress" : "lobby"}
                      {r.entryTrc > 0 ? ` · entry ${r.entryTrc} TRC` : " · no stake"}
                    </p>
                  </div>
                  {r.status === "in_progress" && r.matchId ? (
                    <Link href={`/property-tycoon/${encodeURIComponent(r.matchId)}`} className="trc-btn-quiet inline-flex min-h-9 items-center px-3 text-xs">
                      Watch
                    </Link>
                  ) : (
                    <button type="button" disabled={busy || !isAuthenticated} className="trc-btn-primary min-h-9 rounded-xl px-3 text-xs font-bold disabled:opacity-50" onClick={() => joinRoom(r)}>
                      Join
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <section className="trc-sheet space-y-3 rounded-2xl p-4 sm:p-5">
        <h2 className="flex items-center gap-2 text-base font-bold">
          <Trophy className="h-4 w-4 text-amber-300" aria-hidden /> Tournaments
        </h2>
        {tournaments.length === 0 ? (
          <p className="text-sm text-[var(--trc-ink-muted)]">No tournaments are open. Staff schedule them (up to 32 entrants, tables of four).</p>
        ) : (
          <ul className="space-y-2">
            {tournaments.map((t) => (
              <TournamentCard key={t.id} id={t.id} title={t.title} status={t.status} isAuthenticated={isAuthenticated} />
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
