"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Award, ShieldAlert, Trophy } from "lucide-react";
import type {
  ChampionshipQualificationRecord,
  OfficialChampionshipRecord,
  TitleHistoryRecord,
} from "@/lib/boxing/ecosystem-types";
import type { FighterRecord } from "@/lib/boxing/types";

export function HeavyweightChampionshipClient() {
  const [championship, setChampionship] = useState<OfficialChampionshipRecord | null>(null);
  const [qualifiers, setQualifiers] = useState<ChampionshipQualificationRecord[]>([]);
  const [history, setHistory] = useState<TitleHistoryRecord[]>([]);
  const [myFighters, setMyFighters] = useState<FighterRecord[]>([]);
  const [selectedFighterId, setSelectedFighterId] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [cRes, fRes] = await Promise.all([
      fetch("/api/boxing/championship", { cache: "no-store" }),
      fetch("/api/boxing/fighters", { cache: "no-store" }),
    ]);
    const [cJ, fJ] = await Promise.all([cRes.json(), fRes.json()]);
    setChampionship(cJ.championship ?? null);
    setQualifiers(cJ.qualifiers ?? []);
    setHistory(cJ.titleHistory ?? []);
    if (Array.isArray(fJ.fighters)) {
      const hws = fJ.fighters.filter((f: FighterRecord) => f.division === "Heavyweight");
      setMyFighters(hws);
      setSelectedFighterId((prev) => prev || hws[0]?.id || "");
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function applyForQualifier() {
    if (!championship || !selectedFighterId) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/boxing/championship", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          championshipId: championship.id,
          fighterId: selectedFighterId,
        }),
      });
      const j = await res.json();
      setMsg(
        res.ok
          ? "Submitted Heavyweight qualification application for platform admin approval."
          : j.error ?? "Qualification requirements not met.",
      );
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-4 py-6 text-slate-100">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <Link href="/games/boxing" className="font-bold text-amber-400 hover:underline">
          ← Back to TRC Boxing Hub
        </Link>
        <Link href="/boxing/tournaments" className="text-slate-300 hover:text-white">
          Member Tournaments →
        </Link>
      </div>

      {/* Platform Crown Banner */}
      <div className="rounded-2xl border border-amber-500/50 bg-gradient-to-br from-amber-950/40 via-slate-950 to-slate-900 p-6 shadow-2xl">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-[11px] font-bold uppercase tracking-widest text-amber-400">
              Platform-Controlled Exclusive Crown
            </p>
            <h1 className="mt-1 flex items-center gap-2 text-2xl font-black text-white sm:text-3xl">
              <Trophy className="h-6 w-6 text-amber-400" />
              {championship?.seasonName ?? "TRC Heavyweight Championship"}
            </h1>
            <p className="mt-1 text-xs text-slate-300">
              No purchase or member tournament can award this belt. Qualifiers require approved{" "}
              <strong>Heavyweight</strong> status,{" "}
              <strong>&gt;= {championship?.minProWins ?? 3} professional wins</strong>, and{" "}
              <strong>&gt;= {championship?.minRating ?? 1500} Glicko-2 rating</strong>.
            </p>
          </div>
          <span className="rounded-full border border-amber-400/40 bg-amber-500/20 px-3 py-1 text-xs font-black uppercase text-amber-300">
            Stage: {championship?.status.replace("_", " ") ?? "Pending"}
          </span>
        </div>

        {msg && (
          <div className="mt-4 rounded-xl border border-amber-500/40 bg-slate-900 px-3 py-2 text-xs text-amber-200">
            {msg}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-amber-500/20 pt-4 text-xs">
          {myFighters.length > 0 ? (
            <>
              <select
                value={selectedFighterId}
                onChange={(e) => setSelectedFighterId(e.target.value)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-2 text-white"
              >
                {myFighters.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name} (Heavyweight)
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={busy || !championship}
                onClick={applyForQualifier}
                className="rounded-xl bg-amber-500 px-4 py-2 font-black text-slate-950"
              >
                Apply for Official Qualifiers
              </button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-slate-400">
              <ShieldAlert className="h-4 w-4 text-amber-400" /> Only Heavyweight division fighters on
              your stable can apply for official title qualifiers.
            </span>
          )}
        </div>
      </div>

      {/* Approved & Pending Qualifiers + Hall of Champions */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
          <h2 className="text-sm font-black text-white">Heavyweight Contenders & Qualifiers</h2>
          {qualifiers.length === 0 ? (
            <p className="mt-2 text-xs text-slate-400">No Heavyweight applications submitted yet.</p>
          ) : (
            <div className="mt-3 flex flex-col gap-2">
              {qualifiers.map((q) => (
                <div
                  key={q.id}
                  className="flex items-center justify-between rounded-xl border border-slate-800 bg-slate-900/70 p-2.5 text-xs"
                >
                  <div>
                    <Link
                      href={`/boxing/fighters/${q.fighterId}`}
                      className="font-bold text-white hover:text-amber-300"
                    >
                      {q.fighterName}
                    </Link>
                    <div className="text-[11px] text-slate-400">
                      Rating {Math.round(q.rating)} · {q.proWins} Pro Wins
                    </div>
                  </div>
                  <span className="rounded bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-300">
                    {q.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-950 p-4">
          <h2 className="flex items-center gap-1.5 text-sm font-black text-amber-300">
            <Award className="h-4 w-4" /> Hall of Champions & Title Defences
          </h2>
          {history.length === 0 ? (
            <p className="mt-2 text-xs text-slate-400">
              Lineage awaits the Season I Heavyweight Champion crowning.
            </p>
          ) : (
            <div className="mt-3 flex flex-col gap-2">
              {history.map((h) => (
                <div
                  key={h.id}
                  className="rounded-xl border border-amber-500/30 bg-slate-900 p-3 text-xs"
                >
                  <div className="font-black text-amber-300">
                    {h.championNameSnapshot}{" "}
                    {h.isTitleDefence ? "(Title Defence)" : "(Crowned Undisputed Champion)"}
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-300">
                    {h.defeatedNameSnapshot ? `def. ${h.defeatedNameSnapshot} · ` : ""}
                    {h.method} · Round {h.endedRound}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
