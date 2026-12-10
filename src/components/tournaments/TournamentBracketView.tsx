"use client";

import type { SpectatorViewMode } from "@/lib/arena/projection";
import type { BracketMatchNode } from "@/lib/tournaments/brackets";
import { groupBracketRounds } from "@/lib/games/board-stage";

export interface TournamentBracketViewProps {
  title: string;
  nodes: BracketMatchNode[];
  participantNames?: Record<string, string>;
  mode?: SpectatorViewMode;
  onSelectMatch?: (matchKey: string) => void;
}

export function TournamentBracketView({
  title,
  nodes,
  participantNames = {},
  mode = "full_broadcast",
  onSelectMatch,
}: TournamentBracketViewProps) {
  const grouped = groupBracketRounds(nodes);
  const nameOf = (id: string | null) => {
    if (!id) return "TBD";
    return participantNames[id] || id.slice(0, 8);
  };

  function renderMatchCard(node: BracketMatchNode) {
    return (
      <div
        key={node.key}
        className={`rounded-2xl border p-3 text-xs space-y-1.5 ${
          node.status === "completed"
            ? "border-emerald-400/35 bg-emerald-950/20"
            : node.status === "ready"
            ? "border-amber-400/45 bg-amber-500/10"
            : "border-white/10 bg-white/[0.03]"
        }`}
      >
        <div className="flex items-center justify-between text-[10px] uppercase tracking-wider text-zinc-400">
          <span>{node.label || node.key}</span>
          <span>{node.status}</span>
        </div>
        {node.slots.map((slot) => {
          const isWinner = Boolean(slot.participantId && node.winnerId === slot.participantId);
          return (
            <div
              key={slot.slot}
              className={`flex items-center justify-between rounded-lg px-2 py-1 ${
                isWinner ? "bg-amber-400/20 font-semibold text-amber-100" : "text-zinc-200"
              }`}
            >
              <span className="truncate">{nameOf(slot.participantId)}</span>
              {isWinner ? <span className="text-[10px] text-amber-300">W</span> : null}
            </div>
          );
        })}
        {onSelectMatch && node.status === "ready" ? (
          <button
            type="button"
            onClick={() => onSelectMatch(node.key)}
            className="mt-1 w-full rounded-lg border border-amber-400/40 py-1 text-[11px] font-semibold text-amber-200 hover:bg-amber-400/15"
          >
            Watch / Open Match
          </button>
        ) : null}
      </div>
    );
  }

  return (
    <section
      aria-label={`${title} tournament bracket`}
      className="rounded-3xl border border-amber-400/25 bg-black/70 p-4 sm:p-5 space-y-5"
    >
      <div className="flex items-center justify-between">
        <h2 className="font-display text-lg font-bold text-white">{title}</h2>
        <span className="text-[11px] uppercase tracking-wider text-amber-200/80">
          {mode === "low_data" ? "Low-Data Bracket" : "Tournament Bracket"}
        </span>
      </div>

      {grouped.upper.length > 0 ? (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Main / Upper Bracket
          </h3>
          <div className="grid gap-3 overflow-x-auto md:grid-flow-col md:auto-cols-[minmax(200px,1fr)]">
            {grouped.upper.map((col) => (
              <div key={`u-${col.round}`} className="space-y-2">
                <div className="text-[11px] font-semibold text-amber-300">{col.label}</div>
                {col.nodes.map(renderMatchCard)}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {grouped.lower.length > 0 ? (
        <div className="space-y-2">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Lower Bracket
          </h3>
          <div className="grid gap-3 overflow-x-auto md:grid-flow-col md:auto-cols-[minmax(200px,1fr)]">
            {grouped.lower.map((col) => (
              <div key={`l-${col.round}`} className="space-y-2">
                <div className="text-[11px] font-semibold text-zinc-300">{col.label}</div>
                {col.nodes.map(renderMatchCard)}
              </div>
            ))}
          </div>
        </div>
      ) : null}

      {(grouped.grandFinal.length > 0 || grouped.thirdPlace.length > 0) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {grouped.grandFinal.map(renderMatchCard)}
          {grouped.thirdPlace.map(renderMatchCard)}
        </div>
      )}
    </section>
  );
}
