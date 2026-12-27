"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Check, Copy, Eye, Lock, Plus, Search, Swords, UserPlus, Users, XCircle } from "lucide-react";
import type { GameId, RoomVisibility } from "@/lib/board-games/model";
import type { RoomView } from "@/lib/board-games/service";

function formatRulesetLabel(ruleset: string): string {
  switch (ruleset) {
    case "standard_english":
      return "Standard English";
    case "tournament_challenge":
      return "Tournament Challenge";
    case "nigerian_pack_scrabble":
      return "Nigerian Vocab Pack";
    case "english_american":
      return "8×8 English Checkers";
    case "international_draughts":
      return "10×10 International";
    default:
      return ruleset.replace(/_/g, " ");
  }
}

export function RoomsDiscoveryView({
  defaultGame,
  roomId,
  initialCode = "",
  viewerId,
  viewerRating,
  onOpenCreateRoom,
  onOpenMatchmaking,
}: {
  defaultGame: GameId;
  roomId?: string;
  initialCode?: string;
  viewerId: string;
  viewerRating: number;
  onOpenCreateRoom: () => void;
  onOpenMatchmaking: () => void;
}) {
  const router = useRouter();
  const [gameFilter, setGameFilter] = useState<GameId | "all">(defaultGame);
  const [wagerFilter, setWagerFilter] = useState<"all" | "free" | "wagered">("all");
  const [statusFilter, setStatusFilter] = useState<"open" | "in_progress" | "all">("all");
  const [visibilityFilter, setVisibilityFilter] = useState<RoomVisibility | "all">("all");
  const [rulesetFilter, setRulesetFilter] = useState("all");
  const [playerCountFilter, setPlayerCountFilter] = useState("");
  const [spectatorsFilter, setSpectatorsFilter] = useState<"all" | "1" | "0">("all");
  const [minEntry, setMinEntry] = useState("");
  const [maxEntry, setMaxEntry] = useState("");
  const [exactEntry, setExactEntry] = useState("");
  const [matchMyRating, setMatchMyRating] = useState(false);
  const [searchText, setSearchText] = useState("");

  const [rooms, setRooms] = useState<RoomView[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [codeModalRoom, setCodeModalRoom] = useState<RoomView | null>(null);
  const [codeInput, setCodeInput] = useState(initialCode);

  const [activeRoom, setActiveRoom] = useState<RoomView | null>(null);
  const [waitingError, setWaitingError] = useState<string | null>(null);
  const [inviteHandle, setInviteHandle] = useState("");
  const [inviteStatus, setInviteStatus] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [busyAction, setBusyAction] = useState(false);
  const [joinTermsAccepted, setJoinTermsAccepted] = useState(false);

  const loadRooms = useCallback(async () => {
    setLoading(true);
    setError(null);
    const q = new URLSearchParams();
    if (gameFilter !== "all") q.set("game", gameFilter);
    q.set("status", statusFilter);
    if (visibilityFilter !== "all") q.set("visibility", visibilityFilter);
    if (wagerFilter === "free") q.set("free", "1");
    if (wagerFilter === "wagered") q.set("wagered", "1");
    if (statusFilter === "open") q.set("available", "1");
    if (rulesetFilter !== "all") q.set("ruleset", rulesetFilter);
    if (playerCountFilter) q.set("players", playerCountFilter);
    if (spectatorsFilter !== "all") q.set("spectators", spectatorsFilter);
    if (minEntry) q.set("min", minEntry);
    if (maxEntry) q.set("max", maxEntry);
    if (exactEntry) q.set("entry", exactEntry);
    if (matchMyRating) q.set("rating", String(viewerRating));
    if (searchText.trim()) q.set("q", searchText.trim());

    try {
      const res = await fetch(`/api/board-games/rooms?${q.toString()}`, { cache: "no-store" });
      const json = await res.json();
      if (!json.ok) {
        setError(json.error ?? "Rooms are unavailable.");
      } else {
        setRooms(json.rooms ?? []);
      }
    } catch {
      setError("Network error loading rooms.");
    } finally {
      setLoading(false);
    }
  }, [
    gameFilter,
    wagerFilter,
    statusFilter,
    visibilityFilter,
    rulesetFilter,
    playerCountFilter,
    spectatorsFilter,
    minEntry,
    maxEntry,
    exactEntry,
    matchMyRating,
    viewerRating,
    searchText,
  ]);

  useEffect(() => {
    if (!roomId) void loadRooms();
  }, [roomId, loadRooms]);

  // Waiting-room polling when viewing `/games/<game>/rooms/<roomId>`
  useEffect(() => {
    if (!roomId) return;
    let cancelled = false;
    const pull = async () => {
      try {
        const qs = codeInput ? `?code=${encodeURIComponent(codeInput)}` : "";
        const res = await fetch(`/api/board-games/rooms/${encodeURIComponent(roomId)}${qs}`, { cache: "no-store" });
        const json = await res.json();
        if (cancelled) return;
        if (!json.ok) {
          setWaitingError(json.error ?? "Room unavailable.");
          return;
        }
        const rm = json.room as RoomView;
        setActiveRoom(rm);
        setWaitingError(null);
        if (rm.matchId) {
          router.push(`/games/${rm.game}/match/${encodeURIComponent(rm.matchId)}`);
        }
      } catch {
        if (!cancelled) setWaitingError("Reconnecting to waiting room…");
      }
    };
    void pull();
    const iv = window.setInterval(() => void pull(), 2200);
    return () => {
      cancelled = true;
      window.clearInterval(iv);
    };
  }, [roomId, codeInput, router]);

  async function joinRoom(targetRoomId: string, game: GameId, code?: string, termsAccepted = false) {
    setBusyAction(true);
    setError(null);
    setWaitingError(null);
    try {
      const res = await fetch(`/api/board-games/rooms/${encodeURIComponent(targetRoomId)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "join", code, termsAccepted }),
      });
      const json = await res.json();
      if (!json.ok) {
        const msg = json.error ?? "Could not join room.";
        setError(msg);
        setWaitingError(msg);
        return false;
      }
      setCodeModalRoom(null);
      if (json.matchId) {
        router.push(`/games/${game}/match/${encodeURIComponent(json.matchId)}`);
      } else {
        router.push(`/games/${game}/rooms/${encodeURIComponent(json.room.id)}${json.room.code ? `?code=${encodeURIComponent(json.room.code)}` : ""}`);
      }
      return true;
    } finally {
      setBusyAction(false);
    }
  }

  async function cancelActiveRoom() {
    if (!activeRoom) return;
    setBusyAction(true);
    try {
      const res = await fetch(`/api/board-games/rooms/${encodeURIComponent(activeRoom.id)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      const json = await res.json();
      if (!json.ok) {
        setWaitingError(json.error ?? "Could not cancel room.");
      } else {
        router.push(`/games/${defaultGame}/rooms`);
      }
    } finally {
      setBusyAction(false);
    }
  }

  async function sendInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRoom || !inviteHandle.trim()) return;
    setBusyAction(true);
    setInviteStatus(null);
    try {
      const res = await fetch(`/api/board-games/rooms/${encodeURIComponent(activeRoom.id)}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "invite", handle: inviteHandle.trim() }),
      });
      const json = await res.json();
      if (!json.ok) {
        setInviteStatus(json.error ?? "Could not send invite.");
      } else {
        setInviteStatus(`Invited ${json.displayName}!`);
        setInviteHandle("");
      }
    } finally {
      setBusyAction(false);
    }
  }

  if (roomId) {
    if (!activeRoom) {
      return (
        <section className="trc-card space-y-4 rounded-2xl p-6">
          <h2 className="font-display text-xl font-bold text-[var(--trc-ink)]">Opening Waiting Room…</h2>
          {waitingError ? <p className="text-sm text-rose-400">{waitingError}</p> : null}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void joinRoom(roomId, defaultGame, codeInput);
            }}
            className="flex flex-wrap items-center gap-2"
          >
            <input
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder="Private room code (if required)"
              className="rounded-lg border border-white/15 bg-[#0B0E14] px-3 py-2 font-mono text-sm uppercase text-white"
            />
            <button type="submit" disabled={busyAction} className="rounded-lg bg-[#D4A359] px-4 py-2 text-xs font-semibold text-[#0C0F14]">
              Unlock Room
            </button>
            <Link href={`/games/${defaultGame}/rooms`} className="rounded-lg border border-white/15 px-3 py-2 text-xs text-slate-300">
              Back to Rooms
            </Link>
          </form>
        </section>
      );
    }

    const isSeated = activeRoom.players.some((p) => p.userId === viewerId);
    const isHost = activeRoom.hostId === viewerId;
    const shareUrl =
      typeof window !== "undefined"
        ? `${window.location.origin}/games/${activeRoom.game}/rooms/${activeRoom.id}${activeRoom.code ? `?code=${encodeURIComponent(activeRoom.code)}` : ""}`
        : "";

    return (
      <section className="space-y-4">
        <div className="trc-card space-y-4 rounded-2xl p-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs font-bold uppercase tracking-wider text-[#D4A359]">
                {activeRoom.game} · Waiting Room · {activeRoom.visibility === "private" ? "Private" : "Public"}
              </p>
              <h2 className="mt-1 font-display text-2xl font-bold text-white">{activeRoom.name}</h2>
              <p className="mt-1 text-xs text-slate-400">
                {formatRulesetLabel(activeRoom.ruleset)} ·{" "}
                {activeRoom.entryFee > 0 ? `${activeRoom.entryFee.toLocaleString()} TRC Escrow` : "Free Entry"} ·{" "}
                {activeRoom.turnTimerSeconds}s turn clock · {activeRoom.seated}/{activeRoom.maxPlayers} seated
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {activeRoom.code ? (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(shareUrl).catch(() => {});
                    setCopiedLink(true);
                    window.setTimeout(() => setCopiedLink(false), 1800);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-[#D4A359]/40 bg-[#D4A359]/15 px-3 py-2 font-mono text-xs font-semibold text-[#F2D399]"
                >
                  {copiedLink ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  <span>{copiedLink ? "Link Copied" : `Code: ${activeRoom.code}`}</span>
                </button>
              ) : null}
              {isHost && activeRoom.visibility === "private" ? (
                <button
                  type="button"
                  onClick={() => {
                    const href = `${window.location.origin}/games/private-requests?game=${activeRoom.game}&roomId=${encodeURIComponent(activeRoom.id)}`;
                    navigator.clipboard?.writeText(href).then(() => { setCopiedLink(true); window.setTimeout(() => setCopiedLink(false), 1800); }).catch(() => setWaitingError("Could not copy access-request link."));
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 py-2 text-xs font-semibold text-slate-200"
                >
                  <Copy className="h-3.5 w-3.5" /> Copy access request link
                </button>
              ) : null}
              <Link href={`/games/${defaultGame}/rooms`} className="rounded-lg border border-white/15 px-3 py-2 text-xs text-slate-300">
                All Rooms
              </Link>
            </div>
          </div>

          {waitingError ? (
            <div className="rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200">{waitingError}</div>
          ) : null}

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: activeRoom.maxPlayers }, (_, seatIdx) => {
              const seatedPlayer = activeRoom.players.find((p) => p.seat === seatIdx);
              return (
                <div
                  key={seatIdx}
                  className={`rounded-xl border p-4 ${
                    seatedPlayer ? "border-emerald-500/35 bg-emerald-950/20" : "border-dashed border-white/15 bg-[#0B0E14]"
                  }`}
                >
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">Seat #{seatIdx + 1}</p>
                  {seatedPlayer ? (
                    <div className="mt-1">
                      <p className="font-semibold text-white">{seatedPlayer.displayName}</p>
                      <p className="text-xs text-slate-400">Rating {seatedPlayer.rating} · Escrow Ready</p>
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-slate-500">Waiting for player…</p>
                  )}
                </div>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-4">
            {isHost && activeRoom.status === "open" ? (
              <form onSubmit={sendInvite} className="flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={inviteHandle}
                  onChange={(e) => setInviteHandle(e.target.value)}
                  placeholder="Invite @username"
                  className="rounded-lg border border-white/15 bg-[#0B0E14] px-3 py-2 text-xs text-white placeholder:text-slate-500"
                />
                <button
                  type="submit"
                  disabled={busyAction || !inviteHandle.trim()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-2 text-xs font-semibold text-white hover:bg-white/15 disabled:opacity-40"
                >
                  <UserPlus className="h-3.5 w-3.5 text-[#D4A359]" /> Send Invite
                </button>
                {inviteStatus ? <span className="text-xs text-emerald-300">{inviteStatus}</span> : null}
              </form>
            ) : (
              <span className="text-xs text-slate-400">Match launches automatically once all seats fill.</span>
            )}

            <div className="flex flex-wrap gap-2">
              {!isSeated && activeRoom.entryFee > 0 && activeRoom.status === "open" ? (
                <label className="max-w-xl flex items-start gap-2 text-xs text-slate-300">
                  <input type="checkbox" checked={joinTermsAccepted} onChange={(e) => setJoinTermsAccepted(e.target.checked)} className="mt-0.5 accent-[#D4A359]" />
                  <span>I accept the {activeRoom.entryFee.toLocaleString()} TRC buy-in for my seat. It is held in escrow, and the platform deducts a fixed 10% commission before payouts. The host’s room rent is separate.</span>
                </label>
              ) : null}
              {!isSeated && activeRoom.status === "open" && activeRoom.seated < activeRoom.maxPlayers ? (
                <button
                  type="button"
                  disabled={busyAction || (activeRoom.entryFee > 0 && !joinTermsAccepted)}
                  onClick={() => void joinRoom(activeRoom.id, activeRoom.game, activeRoom.code ?? (codeInput || undefined), activeRoom.entryFee === 0 || joinTermsAccepted)}
                  className="rounded-lg bg-[#D4A359] px-4 py-2 text-xs font-semibold text-[#0C0F14] hover:bg-[#E2B56E]"
                >
                  Join Table{activeRoom.entryFee > 0 ? ` (${activeRoom.entryFee} TRC)` : ""}
                </button>
              ) : null}
              {isHost && activeRoom.status === "open" ? (
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void cancelActiveRoom()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-rose-950/70 px-3.5 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-900/70"
                >
                  <XCircle className="h-3.5 w-3.5" /> Cancel Room &amp; Refund Stakes
                </button>
              ) : null}
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="space-y-6">
      <div className="flex flex-col justify-between gap-4 md:flex-row md:items-end">
        <div>
          <h2 className="font-display text-2xl font-semibold text-white">Room Discovery &amp; Live Tables</h2>
          <p className="mt-1 text-sm text-slate-400">
            Filter open competitions by game, TRC Coin buy-in, ruleset, seat count, rating band, or watch a live match.
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2.5">
          <button
            type="button"
            onClick={onOpenMatchmaking}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/15 bg-white/10 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-white/15"
          >
            <Swords className="h-3.5 w-3.5 text-[#D4A359]" />
            <span>{defaultGame === "checkers" ? "Quick Match" : "Find Match"}</span>
          </button>
          <button
            type="button"
            onClick={onOpenCreateRoom}
            className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-[#D4A359] px-4 py-2 text-xs font-semibold text-[#0C0F14] transition-colors hover:bg-[#E2B56E]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Create Room</span>
          </button>
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-white/10 bg-[#131820] p-4">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#0B0E14] p-1">
            {(["all", "scrabble", "checkers"] as const).map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGameFilter(g)}
                className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                  gameFilter === g ? "bg-white/15 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                {g === "all" ? "All Games" : g}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#0B0E14] p-1">
            {(["all", "free", "wagered"] as const).map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setWagerFilter(w)}
                className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  wagerFilter === w ? "bg-[#D4A359] text-[#0C0F14]" : "text-slate-400 hover:text-white"
                }`}
              >
                {w === "all" ? "All Stakes" : w === "free" ? "Free Only" : "Coin Wagered"}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1 rounded-lg border border-white/10 bg-[#0B0E14] p-1">
            {(["all", "open", "in_progress"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => setStatusFilter(st)}
                className={`shrink-0 whitespace-nowrap rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                  statusFilter === st ? "bg-white/15 text-white" : "text-slate-400 hover:text-white"
                }`}
              >
                {st === "all" ? "All Tables" : st === "open" ? "Open Seats" : "Live Matches"}
              </button>
            ))}
          </div>

          <div className="relative min-w-[200px] flex-1">
            <Search className="absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search room name…"
              aria-label="Search rooms"
              className="w-full rounded-lg border border-white/10 bg-[#0B0E14] py-2 pr-3 pl-8 text-xs text-white placeholder:text-slate-500 focus:border-[#D4A359] focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2.5 border-t border-white/5 pt-2 sm:grid-cols-4 lg:grid-cols-8">
          <select
            aria-label="Filter by visibility"
            value={visibilityFilter}
            onChange={(e) => setVisibilityFilter(e.target.value as RoomVisibility | "all")}
            className="rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="all">Public &amp; Private</option>
            <option value="public">Public Only</option>
            <option value="private">Private Only</option>
          </select>

          <select
            aria-label="Filter by ruleset"
            value={rulesetFilter}
            onChange={(e) => setRulesetFilter(e.target.value)}
            className="rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="all">All Rulesets</option>
            <option value="standard_english">Scrabble · Standard</option>
            <option value="tournament_challenge">Scrabble · Challenge</option>
            <option value="nigerian_pack_scrabble">Scrabble · Nigerian</option>
            <option value="english_american">Checkers · 8×8 English</option>
            <option value="international_draughts">Checkers · 10×10 Intl</option>
          </select>

          <select
            aria-label="Filter by player count"
            value={playerCountFilter}
            onChange={(e) => setPlayerCountFilter(e.target.value)}
            className="rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="">Any Seat Count</option>
            <option value="2">2 Players</option>
            <option value="4">4 Players</option>
          </select>

          <select
            aria-label="Filter by spectator setting"
            value={spectatorsFilter}
            onChange={(e) => setSpectatorsFilter(e.target.value as "all" | "1" | "0")}
            className="rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-200"
          >
            <option value="all">Spectators: Any</option>
            <option value="1">Spectators Open</option>
            <option value="0">Spectators Off</option>
          </select>

          <input
            type="number"
            min={0}
            value={minEntry}
            onChange={(e) => setMinEntry(e.target.value)}
            placeholder="Min TRC"
            aria-label="Minimum buy-in"
            className="rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-white placeholder:text-slate-500"
          />

          <input
            type="number"
            min={0}
            value={maxEntry}
            onChange={(e) => setMaxEntry(e.target.value)}
            placeholder="Max TRC"
            aria-label="Maximum buy-in"
            className="rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-white placeholder:text-slate-500"
          />

          <input
            type="number"
            min={0}
            value={exactEntry}
            onChange={(e) => setExactEntry(e.target.value)}
            placeholder="Exact Entry"
            aria-label="Exact entry amount"
            className="rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-1.5 font-mono text-xs tabular-nums text-white placeholder:text-slate-500"
          />

          <label className="flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-white/10 bg-[#0B0E14] px-2.5 py-1.5 text-xs text-slate-200">
            <input type="checkbox" checked={matchMyRating} onChange={(e) => setMatchMyRating(e.target.checked)} />
            My Rating ({viewerRating})
          </label>
        </div>
      </div>

      {error ? (
        <div role="alert" className="rounded-lg border border-rose-500/30 bg-rose-500/15 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      ) : null}

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-400">Loading active TRC rooms…</div>
      ) : rooms.length === 0 ? (
        <div className="space-y-2 rounded-xl border border-white/10 bg-[#131820] py-14 text-center">
          <p className="text-sm font-medium text-slate-200">No rooms match your current filters</p>
          <p className="text-xs text-slate-400">Adjust filters or create a custom table with your rules and buy-in.</p>
          <button type="button" onClick={() => void loadRooms()} className="mt-2 px-4 py-1.5 text-xs font-medium text-[#D4A359] hover:text-[#F2D399]">
            Refresh Rooms
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {rooms.map((room) => {
            const openSeats = Math.max(0, room.maxPlayers - room.seated);
            const isWagered = room.entryFee > 0;
            const prizePool = isWagered ? Math.floor(room.entryFee * room.maxPlayers * (1 - room.commissionBps / 10_000)) : 0;
            const splitParts = [
              `${room.formula.firstPlacePercent}%`,
              ...(room.formula.secondPlaceEnabled ? [`${room.formula.secondPlacePercent}%`] : []),
              ...(room.formula.thirdPlaceEnabled ? [`${room.formula.thirdPlacePercent}%`] : []),
            ].join(" / ");
            const alreadySeated = room.players.some((p) => p.userId === viewerId);

            return (
              <div
                key={room.id}
                className="flex flex-col justify-between gap-4 rounded-xl border border-white/10 bg-[#131820] p-5 transition-colors hover:border-white/20"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                    <div className="flex items-center gap-2 truncate">
                      <span className="font-semibold capitalize text-[#D4A359]">{room.game}</span>
                      <span aria-hidden="true">·</span>
                      <span>{formatRulesetLabel(room.ruleset)}</span>
                      <span aria-hidden="true">·</span>
                      <span className="inline-flex items-center gap-1">
                        {room.visibility === "private" ? <Lock className="h-3 w-3" /> : null}
                        {room.visibility === "private" ? "Private" : "Public"}
                      </span>
                    </div>
                    <span className={`shrink-0 text-xs font-medium ${room.status === "in_progress" ? "text-emerald-400" : "text-amber-300"}`}>
                      {room.status === "in_progress" ? "Live Match" : `${openSeats} Seat${openSeats === 1 ? "" : "s"} Open`}
                    </span>
                  </div>

                  <h3 className="text-base font-semibold text-white">{room.name}</h3>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-400">
                    <span>
                      Host: <strong className="font-medium text-slate-200">{room.hostName}</strong>
                    </span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Users className="h-3.5 w-3.5" /> {room.seated}/{room.maxPlayers} Players
                    </span>
                    {room.allowSpectators ? (
                      <span className="inline-flex items-center gap-1 tabular-nums">
                        <Eye className="h-3.5 w-3.5" /> {room.spectatorCount} watching
                        {isWagered && room.spectatorDelaySeconds > 0 ? ` (${room.spectatorDelaySeconds}s delay)` : ""}
                      </span>
                    ) : null}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3">
                  <div className="text-xs">
                    {isWagered ? (
                      <div className="flex items-center gap-2">
                        <span className="font-mono font-semibold tabular-nums text-[#D4A359]">
                          {room.entryFee.toLocaleString()} TRC Entry
                        </span>
                        <span className="text-slate-500">·</span>
                        <span className="font-mono tabular-nums text-slate-300">
                          Pool {prizePool.toLocaleString()} TRC ({splitParts})
                        </span>
                      </div>
                    ) : (
                      <span className="font-medium text-emerald-400">Free Entry · Ranked Eligible</span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {room.allowSpectators && room.status === "in_progress" && room.matchId ? (
                      <Link
                        href={`/games/${room.game}/spectate/${encodeURIComponent(room.matchId)}`}
                        className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-lg bg-emerald-700 px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-emerald-600"
                      >
                        <Eye className="h-3.5 w-3.5" /> Watch Broadcast
                      </Link>
                    ) : null}

                    {alreadySeated && room.status === "open" ? (
                      <Link
                        href={`/games/${room.game}/rooms/${encodeURIComponent(room.id)}`}
                        className="shrink-0 whitespace-nowrap rounded-lg border border-[#D4A359]/50 bg-[#D4A359]/15 px-4 py-2 text-xs font-semibold text-[#F2D399]"
                      >
                        Open Waiting Room
                      </Link>
                    ) : room.status === "open" && openSeats > 0 ? (
                      <button
                        type="button"
                        disabled={busyAction}
                        onClick={() => {
                          if (room.entryFee > 0 || (room.visibility === "private" && !room.code)) {
                            setCodeModalRoom(room);
                            setCodeInput(room.code ?? "");
                            setJoinTermsAccepted(false);
                          } else {
                            void joinRoom(room.id, room.game, room.code ?? undefined, true);
                          }
                        }}
                        className="shrink-0 whitespace-nowrap rounded-lg bg-[#D4A359] px-4 py-2 text-xs font-semibold text-[#0C0F14] transition-colors hover:bg-[#E2B56E]"
                      >
                        {room.visibility === "private" && !room.code ? "Enter Code" : "Join Table"}
                      </button>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {codeModalRoom ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void joinRoom(codeModalRoom.id, codeModalRoom.game, codeInput || codeModalRoom.code || undefined, codeModalRoom.entryFee === 0 || joinTermsAccepted);
            }}
            className="w-full max-w-sm space-y-4 rounded-2xl border border-white/15 bg-[#131820] p-6"
          >
            <div>
              <h3 className="font-display text-base font-semibold text-white">{codeModalRoom.entryFee > 0 ? "Confirm Wager Entry" : "Private Room Access"}</h3>
              <p className="mt-1 text-xs text-slate-400">
                Enter the room code if required to join <strong>{codeModalRoom.name}</strong>. Approved access requests do not need a code.
              </p>
            </div>
            <input
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder="e.g. A4F92C"
              aria-label="Private room code"
              className="w-full rounded-lg border border-white/15 bg-[#0B0E14] px-3 py-2 font-mono text-sm uppercase text-white"
            />
            {codeModalRoom.entryFee > 0 ? (
              <label className="flex items-start gap-2 text-xs text-slate-300">
                <input type="checkbox" checked={joinTermsAccepted} onChange={(e) => setJoinTermsAccepted(e.target.checked)} className="mt-0.5 accent-[#D4A359]" />
                <span>I accept the {codeModalRoom.entryFee.toLocaleString()} TRC buy-in. It is held in escrow and a fixed 10% platform commission is deducted before payouts. The host’s private room rent is not part of my buy-in.</span>
              </label>
            ) : null}
            {error ? <p className="text-xs text-rose-300">{error}</p> : null}
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setCodeModalRoom(null)}
                className="rounded-lg px-3.5 py-2 text-xs text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button type="submit" disabled={busyAction || (codeModalRoom.entryFee > 0 && !joinTermsAccepted)} className="rounded-lg bg-[#D4A359] px-4 py-2 text-xs font-semibold text-[#0C0F14]">
                Join Table
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </section>
  );
}
