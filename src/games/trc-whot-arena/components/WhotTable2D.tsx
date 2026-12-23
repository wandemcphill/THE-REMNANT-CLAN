"use client";

import { Bot, RotateCcw, WifiOff } from "lucide-react";
import { getAvatarById } from "@/lib/games/whot/avatars/registry";
import { getCardTheme, SHAPE_LABELS, type WhotCard, type WhotShape } from "@/lib/games/whot/cards/catalogue";
import type { SpectatorPublicProjection } from "@/lib/games/whot/spectator/projection";

const GLYPH: Record<WhotShape, string> = {
  ball: "●",
  angle: "▲",
  cross: "✚",
  carpet: "■",
  star: "★",
  whot: "W",
};

type PlayerPosition = "north" | "south" | "west" | "east" | "north-west" | "north-east";

function positionPlayers(projection: SpectatorPublicProjection, localPlayerId: string, spectator: boolean) {
  const players = [...projection.players].sort((a, b) => a.seatIndex - b.seatIndex);
  if (players.length === 0) return [];
  const localIndex = spectator ? -1 : players.findIndex((player) => player.id === localPlayerId);
  const oriented = localIndex >= 0
    ? players.map((_, index) => players[(index + localIndex) % players.length])
    : players;
  const positions: PlayerPosition[] = players.length === 2
    ? ["south", "north"]
    : players.length === 3
      ? ["south", "west", "east"]
      : players.length === 4
        ? ["south", "west", "north", "east"]
        : ["south", "west", "north-west", "north", "north-east", "east"];
  return oriented.map((player, index) => ({ player, position: positions[index] ?? "north" }));
}

function PlayerSeat({
  player,
  position,
  isLocal,
}: {
  player: SpectatorPublicProjection["players"][number];
  position: PlayerPosition;
  isLocal: boolean;
}) {
  const avatar = getAvatarById(player.avatarId);
  const tint = avatar?.visualPalette.accentHex ?? "#6D8F83";
  const positionClass: Record<PlayerPosition, string> = {
    north: "left-1/2 top-3 -translate-x-1/2",
    south: "bottom-3 left-1/2 -translate-x-1/2",
    west: "left-2 top-1/2 -translate-y-1/2",
    east: "right-2 top-1/2 -translate-y-1/2",
    "north-west": "left-3 top-3",
    "north-east": "right-3 top-3",
  };
  return (
    <div className={`absolute z-10 flex min-w-[116px] max-w-[42%] items-center gap-2 rounded-xl border px-2.5 py-2 shadow-lg backdrop-blur-sm ${positionClass[position]} ${player.isActiveTurn ? "border-emerald-300/80 bg-[#10291f]/95 ring-2 ring-emerald-300/20" : "border-white/10 bg-[#0b1714]/90"}`}>
      <div className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full border-2 bg-[#18251f] text-xs font-bold text-white" style={{ borderColor: tint }}>
        {player.profilePhotoUrl
          ? <img src={player.profilePhotoUrl} alt="" className="h-full w-full object-cover" />
          : <span>{player.displayName.slice(0, 2).toUpperCase()}</span>}
      </div>
      <div className="min-w-0">
        <div className="flex items-center gap-1">
          <span className="truncate text-xs font-semibold text-white">{player.username ? "@" + player.username : player.displayName}</span>
          {isLocal ? <span className="rounded bg-emerald-300/15 px-1 py-0.5 text-[8px] font-bold text-emerald-100">YOU</span> : null}
          {player.kind === "computer" ? <Bot className="h-3 w-3 shrink-0 text-emerald-200" aria-label="Computer" /> : null}
        </div>
        <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-slate-300">
          <span>{player.cardCount} {player.cardCount === 1 ? "card" : "cards"}</span>
          {player.announcedLastCard ? <span className="font-bold text-amber-300">LAST!</span> : null}
          {player.connectionStatus !== "connected" && player.kind === "human" ? <WifiOff className="h-3 w-3 text-amber-300" aria-label="Reconnecting" /> : null}
        </div>
      </div>
    </div>
  );
}

function CardFace({ card, theme }: { card: WhotCard | null; theme: ReturnType<typeof getCardTheme> }) {
  if (!card) {
    return <div className="flex h-28 w-20 items-center justify-center rounded-xl border border-dashed border-white/25 bg-white/5 text-xs text-white/50">No card</div>;
  }
  const special = card.isWhot || card.shape === "whot";
  const glyph = GLYPH[card.shape];
  return (
    <div
      className="relative flex h-28 w-20 flex-col items-center justify-between rounded-xl border-2 p-2 shadow-xl sm:h-32 sm:w-24"
      style={{ background: theme.faceBackground, color: theme.faceInkPrimary, borderColor: theme.borderAccent }}
      aria-label={special ? "WHOT 20 card" : SHAPE_LABELS[card.shape].nigerian + " " + card.number}
    >
      <div className="flex w-full items-center justify-between text-[10px] font-black">
        <span>{special ? "W" : card.number}</span>
        <span>{special ? "20" : SHAPE_LABELS[card.shape].nigerian.toUpperCase()}</span>
      </div>
      <div className="text-4xl font-black leading-none sm:text-5xl">{glyph}</div>
      <div className="flex w-full items-center justify-between text-[10px] font-black">
        <span>{special ? "WHOT" : GLYPH[card.shape]}</span>
        <span>{special ? "W" : card.number}</span>
      </div>
    </div>
  );
}

function MarketStack({ count }: { count: number }) {
  return (
    <div className="flex flex-col items-center gap-1.5">
      <div className="relative h-28 w-20 sm:h-32 sm:w-24">
        <div className="absolute left-1.5 top-1.5 h-full w-full rotate-3 rounded-xl border border-emerald-100/30 bg-[#164a39]" />
        <div className="absolute inset-0 flex flex-col items-center justify-center rounded-xl border-2 border-emerald-200/70 bg-[#123d31] text-emerald-100 shadow-xl">
          <span className="text-3xl font-black">W</span>
          <span className="mt-1 text-[9px] font-bold tracking-[0.2em]">TRC WHOT</span>
        </div>
      </div>
      <span className="rounded-full bg-black/30 px-2.5 py-1 text-[10px] font-semibold text-slate-200">{count} in market</span>
    </div>
  );
}

/**
 * Flat, touch-friendly WHOT tabletop.
 * It consumes only the public spectator projection; private hands remain in the separate local-player dock.
 */
export function WhotTable2D({
  projection,
  localPlayerId,
  spectator = false,
}: {
  projection: SpectatorPublicProjection;
  localPlayerId: string;
  spectator?: boolean;
}) {
  const theme = getCardTheme(projection.cardTheme);
  const seats = positionPlayers(projection, localPlayerId, spectator);
  const active = projection.players.find((player) => player.id === projection.activePlayerId);
  const penalty = projection.pendingPenalty.accumulatedCards;
  const phaseLabel = projection.phase === "awaiting_whot_shape"
    ? "Waiting for WHOT shape declaration"
    : projection.phase === "round_over"
      ? "Round complete"
      : projection.phase === "match_over"
        ? "Match complete"
        : projection.phase === "cancelled"
          ? "Match cancelled"
          : "Play your card or draw from the market";

  return (
    <section className="mx-auto w-full max-w-5xl px-2 pb-2 pt-1 sm:px-4" aria-label="TRC WHOT 2D table">
      <div className="relative min-h-[310px] overflow-hidden rounded-[28px] border border-emerald-200/15 bg-[#0e231c] shadow-[0_20px_70px_rgba(0,0,0,0.35)] sm:min-h-[420px]">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,_rgba(43,106,79,0.35),_transparent_70%)]" />
        <div className="pointer-events-none absolute inset-3 rounded-[22px] border border-emerald-100/10 sm:inset-5" />
        {seats.map(({ player, position }) => (
          <PlayerSeat
            key={player.id}
            player={player}
            position={position}
            isLocal={!spectator && player.id === localPlayerId}
          />
        ))}

        <div className="absolute left-1/2 top-1/2 z-[1] flex w-[58%] -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-3 text-center sm:w-[44%]">
          <div className="flex flex-wrap items-center justify-center gap-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-emerald-100/75">
            <span>{projection.rulesetName}</span>
            <span className="text-emerald-100/35">•</span>
            <span>Round {projection.roundNumber}</span>
            <span className="text-emerald-100/35">•</span>
            <span>Turn {projection.turnNumber}</span>
          </div>

          <div className="flex items-center justify-center gap-3 sm:gap-5">
            <MarketStack count={projection.marketRemainingCount} />
            <div className="flex flex-col items-center gap-1.5">
              <CardFace card={projection.topDiscardCard} theme={theme} />
              <span className="rounded-full bg-black/30 px-2.5 py-1 text-[10px] font-semibold text-slate-200">Top discard</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2">
            <span className="rounded-full border border-emerald-200/15 bg-black/25 px-3 py-1.5 text-[11px] font-semibold text-emerald-50">
              {GLYPH[projection.activeShape]} {SHAPE_LABELS[projection.activeShape].nigerian} · {projection.activeNumber}
            </span>
            <span className="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/25 px-3 py-1.5 text-[11px] text-slate-200">
              <RotateCcw className="h-3 w-3" />
              {projection.direction === "clockwise" ? "Clockwise" : "Reverse"}
            </span>
            {penalty > 0 ? <span className="rounded-full bg-rose-600/90 px-3 py-1.5 text-[11px] font-bold text-white">Pick {penalty}</span> : null}
          </div>
        </div>

        <div className="absolute bottom-2 left-1/2 z-0 -translate-x-1/2 text-[9px] font-bold tracking-[0.35em] text-emerald-100/20 sm:bottom-4">
          THE REMNANT CLAN
        </div>
        <div className="absolute left-1/2 top-2 z-20 -translate-x-1/2 rounded-full border border-white/10 bg-black/35 px-3 py-1 text-[10px] text-white/75 sm:top-4">
          {spectator ? "SPECTATING" : active?.id === localPlayerId ? "YOUR TURN" : (active?.username ? "@" + active.username : active?.displayName ?? "Waiting")}
        </div>
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-slate-400">
        <span>{phaseLabel}</span>
        <span>{projection.discardCount} cards discarded</span>
      </div>
    </section>
  );
}
