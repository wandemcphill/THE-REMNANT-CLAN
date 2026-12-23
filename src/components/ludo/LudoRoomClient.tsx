"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Difficulty } from "@/lib/games/ludo/types";
import type { RoomView } from "@/lib/ludo/room-service";
import { Card, DIFFICULTIES, ErrorNote, Segmented, api, rulesetLabel } from "./hub/shared";

function countdown(ms: number): string {
  if (ms <= 0) return "expired";
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  return `${m}:${String(s).padStart(2, "0")}`;
}

/** Private room lobby: invitations, ready check, host controls, expiry and rematch. State is the server's, polled. */
export function LudoRoomClient({ roomId, viewerId }: { roomId: string; viewerId: string }) {
  const router = useRouter();
  const [view, setView] = useState<RoomView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [identifiers, setIdentifiers] = useState("");
  const [busy, setBusy] = useState(false);
  const [requestLinkCopied, setRequestLinkCopied] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const routed = useRef(false);

  const load = useCallback(async () => {
    const r = await api.room(roomId);
    if (!r.ok) return setLoadError(r.error);
    setLoadError(null);
    setView(r.view);
    if (r.view.room.status === "in_progress" && r.view.room.matchId && !routed.current && r.view.yourSeat !== null) {
      routed.current = true;
      router.push(`/ludo/${encodeURIComponent(r.view.room.matchId)}`);
    }
  }, [roomId, router]);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 2500);
    return () => window.clearInterval(id);
  }, [load]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const act = async (action: Parameters<typeof api.roomAction>[1], body: Record<string, unknown> = {}) => {
    setBusy(true);
    setError(null);
    const r = await api.roomAction(roomId, action, body);
    setBusy(false);
    if (!r.ok) return setError(r.error);
    // A rematch is a brand-new lobby (same settings, previous players re-invited).
    if (action === "rematch" && r.view && r.view.room.id !== roomId) return router.push(`/ludo/room/${encodeURIComponent(r.view.room.id)}`);
    if (r.view) setView(r.view);
    if (action === "leave" || (action === "cancel" && r.ok)) return router.push("/ludo?tab=rooms");
    if (action === "start" && r.matchId) {
      routed.current = true;
      return router.push(`/ludo/${encodeURIComponent(r.matchId)}`);
    }
    void load();
  };

  const invite = async () => {
    const list = identifiers
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (list.length === 0) return;
    await act("invite", { identifiers: list });
    setIdentifiers("");
  };

  if (loadError && !view) {
    return (
      <Card>
        <p className="font-bold">We could not open this room.</p>
        <p className="text-sm text-[var(--trc-ink-muted)]">{loadError}</p>
        <Link href="/ludo?tab=rooms" className="trc-gold-btn inline-flex min-h-10 items-center rounded-xl px-4 text-xs font-bold">
          Back to rooms
        </Link>
      </Card>
    );
  }
  if (!view) return <p className="text-sm text-[var(--trc-ink-muted)]">Loading room...</p>;

  const { room, seats, invites, isHost } = view;
  const mySeat = seats.find((s) => s.userId === viewerId) ?? null;
  const live = seats.filter((s) => s.leftAtMs === null);
  const humans = live.length;
  const open = room.status === "lobby";
  const finished = room.status === "completed";
  const filled = room.aiFill ? room.playerCount : humans;
  // Mirrors the server's start rules (it re-checks them): every non-host seat ready, table full or computer fill on.
  const canStart =
    isHost && open && live.every((s) => s.userId === room.hostUserId || s.ready) && (room.aiFill || humans === room.playerCount) && (humans >= 2 || room.aiFill);

  return (
    <div className="grid gap-5 lg:grid-cols-[1.2fr_1fr]">
      <div className="space-y-5">
        <Card title={room.name}>
          {isHost && open ? (
            <button type="button" className="trc-btn-quiet min-h-9 rounded-lg px-3 text-xs" onClick={() => {
              const href = `${window.location.origin}/games/private-requests?game=ludo&roomId=${encodeURIComponent(room.id)}`;
              void navigator.clipboard.writeText(href).then(() => { setRequestLinkCopied(true); window.setTimeout(() => setRequestLinkCopied(false), 1800); }).catch(() => setError("Could not copy access-request link."));
            }}>{requestLinkCopied ? "Access link copied" : "Copy private-room request link"}</button>
          ) : null}
          <p className="text-sm text-[var(--trc-ink-muted)]">
            {rulesetLabel(room.rulesetId)} <span className="text-xs">({room.rulesetVersion})</span> · {room.playerCount} players · {room.status.replace("_", " ")}
            {open ? ` · closes in ${countdown(room.expiresAtMs - now)}` : ""}
          </p>
          <p className="text-xs text-[var(--trc-ink-muted)]">{view.feeNote}</p>
          <ErrorNote message={error} />
          <ul className="space-y-2">
            {Array.from({ length: room.playerCount }, (_, i) => {
              const seat = live[i];
              return (
                <li key={i} className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/20 p-3 text-sm">
                  {seat ? (
                    <>
                      <span>
                        <strong>{seat.displayName}</strong>
                        {seat.userId === room.hostUserId ? <span className="ml-2 rounded-full bg-amber-300/20 px-2 py-0.5 text-[10px] font-bold uppercase text-amber-200">Host</span> : null}
                        <span className="block text-xs text-[var(--trc-ink-muted)]">{seat.connected ? "Online" : "Away"}</span>
                      </span>
                      <span className="flex items-center gap-2">
                        <span className={`text-xs font-bold ${seat.ready ? "text-emerald-300" : "text-[var(--trc-ink-muted)]"}`}>{seat.ready ? "Ready" : "Not ready"}</span>
                        {isHost && open && seat.userId !== viewerId ? (
                          <button type="button" className="trc-btn-quiet min-h-8 rounded-lg px-2 text-xs" disabled={busy} onClick={() => act("kick", { userId: seat.userId })}>
                            Remove
                          </button>
                        ) : null}
                      </span>
                    </>
                  ) : (
                    <span className="text-[var(--trc-ink-muted)]">{room.aiFill ? `Computer (${room.aiDifficulty})` : "Open seat"}</span>
                  )}
                </li>
              );
            })}
          </ul>
          <div className="flex flex-wrap gap-2">
            {open && mySeat ? (
              <button type="button" className="trc-btn-primary min-h-10 rounded-xl px-4 text-xs font-bold" disabled={busy} onClick={() => act("ready", { ready: !mySeat.ready })}>
                {mySeat.ready ? "Not ready" : "I am ready"}
              </button>
            ) : null}
            {isHost && open ? (
              <button type="button" className="trc-gold-btn min-h-10 rounded-xl px-4 text-xs font-bold disabled:opacity-40" disabled={busy || !canStart} onClick={() => act("start")}>
                Start match ({filled}/{room.playerCount})
              </button>
            ) : null}
            {isHost && finished ? (
              <button type="button" className="trc-gold-btn min-h-10 rounded-xl px-4 text-xs font-bold" disabled={busy} onClick={() => act("rematch")}>
                Rematch
              </button>
            ) : null}
            {room.matchId && (room.status === "in_progress" || finished) && mySeat ? (
              <Link href={`/ludo/${encodeURIComponent(room.matchId)}`} className="trc-btn-primary inline-flex min-h-10 items-center rounded-xl px-4 text-xs font-bold">
                {finished ? "View last match" : "Go to match"}
              </Link>
            ) : null}
            {mySeat && open ? (
              <button type="button" className="trc-btn-quiet min-h-10 rounded-xl px-4 text-xs" disabled={busy} onClick={() => act("leave")}>
                Leave room
              </button>
            ) : null}
            {isHost && open ? (
              <button type="button" className="trc-btn-quiet min-h-10 rounded-xl px-4 text-xs" disabled={busy} onClick={() => act("cancel")}>
                Cancel room
              </button>
            ) : null}
          </div>
          {open && isHost && !canStart ? <p className="text-xs text-[var(--trc-ink-muted)]">Waiting for every player to be ready and every seat to be filled (or turn on computer fill).</p> : null}
        </Card>
      </div>

      <div className="space-y-5">
        {isHost && open ? (
          <Card title="Host controls">
            <label className="block text-sm">
              <span className="text-xs text-[var(--trc-ink-muted)]">Invite by TRC ID or username (separate several with spaces or commas)</span>
              <input className="trc-field mt-1 w-full" value={identifiers} onChange={(e) => setIdentifiers(e.target.value)} placeholder="TRC-1234 amaka_o" />
            </label>
            <button type="button" className="trc-gold-btn min-h-10 rounded-xl px-4 text-xs font-bold" disabled={busy || !identifiers.trim()} onClick={invite}>
              Send invitations
            </button>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={room.aiFill} disabled={busy} onChange={(e) => act("ai-fill", { aiFill: e.target.checked, aiDifficulty: room.aiDifficulty })} />
              Fill empty seats with computer players
            </label>
            {room.aiFill ? (
              <Segmented label="Computer difficulty" value={room.aiDifficulty as Difficulty} options={DIFFICULTIES} onChange={(d) => act("ai-fill", { aiFill: true, aiDifficulty: d })} />
            ) : null}
          </Card>
        ) : null}
        <Card title="Invitations">
          {invites.length === 0 ? (
            <p className="text-sm text-[var(--trc-ink-muted)]">No invitations sent.</p>
          ) : (
            <ul className="space-y-1 text-sm">
              {invites.map((inv) => (
                <li key={inv.id} className="flex justify-between gap-2">
                  <span>{inv.displayName}</span>
                  <span className="text-xs text-[var(--trc-ink-muted)]">{inv.status}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
