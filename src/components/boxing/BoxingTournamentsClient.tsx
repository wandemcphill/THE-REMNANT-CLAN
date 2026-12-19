"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ShieldCheck, Trophy } from "lucide-react";
import { TournamentBracketView } from "@/components/tournaments/TournamentBracketView";
import type { FighterRecord, TournamentSummary } from "@/lib/boxing/types";
import type { BracketMatchNode } from "@/lib/tournaments/brackets";

export function BoxingTournamentsClient() {
  const [tournaments, setTournaments] = useState<TournamentSummary[]>([]);
  const [myFighters, setMyFighters] = useState<FighterRecord[]>([]);
  const [selectedFighterId, setSelectedFighterId] = useState("");
  const [title, setTitle] = useState("");
  const [division, setDivision] = useState("Welterweight");
  const [maxParticipants, setMaxParticipants] = useState<4 | 8 | 16>(8);
  const [bracketType, setBracketType] = useState<"single_elimination" | "round_robin">("single_elimination");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [tRes, fRes] = await Promise.all([
      fetch("/api/boxing/tournaments", { cache: "no-store" }),
      fetch("/api/boxing/fighters", { cache: "no-store" }),
    ]);
    const [tJ, fJ] = await Promise.all([tRes.json(), fRes.json()]);
    if (Array.isArray(tJ.tournaments)) setTournaments(tJ.tournaments);
    if (Array.isArray(fJ.fighters)) {
      setMyFighters(fJ.fighters);
      setSelectedFighterId((prev) => prev || fJ.fighters[0]?.id || "");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function createTournament(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/boxing/tournaments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "create",
          title,
          division,
          maxParticipants,
          bracketType,
        }),
      });
      const j = await res.json();
      setMsg(res.ok ? `Created member tournament "${j.tournament.title}"` : j.error ?? "Failed.");
      if (res.ok) {
        setTitle("");
        await load();
      }
    } finally {
      setBusy(false);
    }
  }

  async function registerFighter(tournamentId: string) {
    if (!selectedFighterId) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/boxing/tournaments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tournamentId, fighterId: selectedFighterId }),
      });
      const j = await res.json();
      setMsg(
        res.ok
          ? `Registered & locked build (${j.snapshot.equalised ? "Equalised 75 OVR" : j.snapshot.fightingStyle})!`
          : j.error ?? "Failed.",
      );
      await load();
    } finally {
      setBusy(false);
    }
  }

  const previewNodes: BracketMatchNode[] = [
    {
      key: "R1-M1",
      round: 1,
      position: 1,
      label: "Quarterfinal 1",
      bracket: "UPPER",
      status: "ready",
      winnerId: null,
      loserId: null,
      slots: [
        { slot: 1, participantId: myFighters[0]?.id ?? null },
        { slot: 2, participantId: null },
      ],
    },
    {
      key: "R1-M2",
      round: 1,
      position: 2,
      label: "Quarterfinal 2",
      bracket: "UPPER",
      status: "pending",
      winnerId: null,
      loserId: null,
      slots: [
        { slot: 1, participantId: null },
        { slot: 2, participantId: null },
      ],
    },
    {
      key: "R2-FINAL",
      round: 2,
      position: 1,
      label: "Bracket Final",
      bracket: "UPPER",
      status: "pending",
      winnerId: null,
      loserId: null,
      slots: [
        { slot: 1, participantId: null },
        { slot: 2, participantId: null },
      ],
    },
  ];

  const participantNames: Record<string, string> = {};
  for (const f of myFighters) participantNames[f.id] = f.name;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4 py-6 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <Link href="/games/boxing" className="text-xs font-bold text-amber-400 hover:underline">
            ← Back to TRC Boxing Hub
          </Link>
          <h1 className="mt-1 text-2xl font-black text-white">Member-Hosted Boxing Tournaments</h1>
          <p className="text-xs text-slate-400">
            Host public or private brackets across weight divisions. The Official TRC Heavyweight
            Championship is platform-only.
          </p>
        </div>
        <Link
          href="/boxing/heavyweight-championship"
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3 py-2 text-xs font-black text-slate-950"
        >
          <Trophy className="h-3.5 w-3.5" /> Official Heavyweight Championship
        </Link>
      </div>

      {msg && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-950/40 px-3 py-2 text-xs text-amber-200">
          {msg}
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <form
          onSubmit={createTournament}
          className="flex flex-col gap-2.5 rounded-2xl border border-slate-800 bg-slate-950 p-4 text-xs lg:col-span-4"
        >
          <h2 className="text-sm font-black text-white">Create Member Tournament</h2>
          <input
            required
            minLength={3}
            maxLength={80}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Lagos Friday Night Welterweight Cup"
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-white"
          />
          <select
            value={division}
            onChange={(e) => setDivision(e.target.value)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-white"
          >
            <option value="Open">Open Weight</option>
            <option value="Featherweight">Featherweight</option>
            <option value="Welterweight">Welterweight</option>
            <option value="Middleweight">Middleweight</option>
            <option value="Heavyweight">Heavyweight</option>
          </select>
          <select
            value={bracketType}
            onChange={(e) => setBracketType(e.target.value as "single_elimination" | "round_robin")}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-white"
          >
            <option value="single_elimination">Single Elimination Bracket</option>
            <option value="round_robin">Round Robin Group Stage</option>
          </select>
          <select
            value={maxParticipants}
            onChange={(e) => setMaxParticipants(Number(e.target.value) as 4 | 8 | 16)}
            className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-white"
          >
            <option value={4}>4 Boxers</option>
            <option value={8}>8 Boxers</option>
            <option value={16}>16 Boxers</option>
          </select>
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-amber-500 py-2 font-black text-slate-950"
          >
            Host Free Tournament
          </button>
          <p className="flex items-center gap-1 text-[11px] text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" /> Member tournaments cannot use the
            protected Official Heavyweight Championship title.
          </p>
        </form>

        <div className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-950 p-4 lg:col-span-8">
          <div className="flex items-center justify-between text-xs">
            <h2 className="text-sm font-black text-white">Active Boxing Tournaments</h2>
            {myFighters.length > 0 && (
              <select
                value={selectedFighterId}
                onChange={(e) => setSelectedFighterId(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-white"
              >
                {myFighters.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} ({f.division})
                  </option>
                ))}
              </select>
            )}
          </div>

          {tournaments.map((t) => (
            <div
              key={t.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-800 bg-slate-900/70 p-3 text-xs"
            >
              <div>
                <div className="font-black text-white">{t.title}</div>
                <div className="text-[11px] text-slate-400">
                  {t.division} · {t.format.replace("_", " ").toUpperCase()} · {t.entryCount}/
                  {t.maxParticipants} Registered · Status: {t.status}
                </div>
              </div>
              <button
                type="button"
                disabled={busy || t.status !== "open" || !selectedFighterId}
                onClick={() => registerFighter(t.id)}
                className="rounded-lg bg-amber-500 px-3 py-1.5 font-black text-slate-950 disabled:opacity-40"
              >
                Register & Lock Boxer
              </button>
            </div>
          ))}
        </div>
      </div>

      <TournamentBracketView
        title="Tournament Bracket Preview"
        nodes={previewNodes}
        participantNames={participantNames}
      />
    </div>
  );
}
