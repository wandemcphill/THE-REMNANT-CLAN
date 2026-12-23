"use client";

import { useCallback, useEffect, useState } from "react";

type Game = "whot" | "scrabble" | "checkers" | "ludo";
type RequestRow = {
  id: string;
  game: Game;
  room_id: string;
  room_name: string;
  host_user_id: string;
  host_name: string;
  requester_user_id: string;
  requester_name: string;
  message: string;
  status: "pending" | "approved" | "declined" | "cancelled" | "expired";
  created_at: string;
  decided_at: string | null;
  expires_at: string;
};

const GAME_NAMES: Record<Game, string> = {
  whot: "WHOT",
  scrabble: "Scrabble",
  checkers: "Checkers",
  ludo: "Ludo",
};

async function api(path: string, init?: RequestInit) {
  const response = await fetch(path, {
    credentials: "same-origin",
    cache: "no-store",
    ...init,
    headers: { ...(init?.body ? { "content-type": "application/json" } : {}), ...(init?.headers ?? {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || body.ok === false) throw new Error(typeof body.error === "string" ? body.error : "Request failed.");
  return body;
}

function stamp(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

export function PrivateRoomRequestsClient() {
  const [game, setGame] = useState<Game>("whot");
  const [roomId, setRoomId] = useState("");
  const [message, setMessage] = useState("");
  const [incoming, setIncoming] = useState<RequestRow[]>([]);
  const [outgoing, setOutgoing] = useState<RequestRow[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await api("/api/private-room-requests");
      setIncoming(Array.isArray(result.incoming) ? result.incoming : []);
      setOutgoing(Array.isArray(result.outgoing) ? result.outgoing : []);
      setError(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not load private-room requests.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const selected = params.get("game");
    if (selected === "whot" || selected === "scrabble" || selected === "checkers" || selected === "ludo") setGame(selected);
    setRoomId(params.get("roomId") ?? "");
    void load();
  }, [load]);

  const createRequest = async () => {
    setBusy(true); setError(null); setNotice(null);
    try {
      await api("/api/private-room-requests", {
        method: "POST",
        body: JSON.stringify({ game, roomId: roomId.trim(), message: message.trim() }),
      });
      setMessage("");
      setNotice("Your private-room access request has been sent to the host.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not send your request.");
    } finally {
      setBusy(false);
    }
  };

  const decide = async (requestId: string, action: "approve" | "decline" | "cancel") => {
    setBusy(true); setError(null); setNotice(null);
    try {
      await api("/api/private-room-requests", {
        method: "PATCH",
        body: JSON.stringify({ requestId, action }),
      });
      setNotice(action === "approve" ? "Access approved. The member can now open your private room." : action === "decline" ? "Request declined." : "Request cancelled.");
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not update the request.");
    } finally {
      setBusy(false);
    }
  };

  const openApprovedRoom = async (item: RequestRow) => {
    setBusy(true); setError(null);
    try {
      if (item.game === "ludo") {
        await api(`/api/ludo/rooms/${encodeURIComponent(item.room_id)}/respond`, {
          method: "POST", body: JSON.stringify({ accept: true }),
        });
        window.location.assign(`/ludo/room/${encodeURIComponent(item.room_id)}`);
        return;
      }
      const href = item.game === "whot"
        ? `/games/whot-arena/rooms/${encodeURIComponent(item.room_id)}`
        : `/games/${item.game}/rooms/${encodeURIComponent(item.room_id)}`;
      window.location.assign(href);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Could not enter this private room.");
      setBusy(false);
    }
  };

  const card = (item: RequestRow, direction: "incoming" | "outgoing") => (
    <article key={item.id} className="rounded-xl border border-white/10 bg-[#111827] p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-white">{item.room_name}</p>
          <p className="mt-1 text-xs text-slate-400">{GAME_NAMES[item.game]} · {direction === "incoming" ? `From ${item.requester_name}` : `Host: ${item.host_name}`}</p>
        </div>
        <span className={`rounded-full px-2 py-1 text-[10px] font-bold uppercase ${item.status === "approved" ? "bg-emerald-500/15 text-emerald-300" : item.status === "pending" ? "bg-amber-500/15 text-amber-200" : "bg-white/10 text-slate-300"}`}>{item.status}</span>
      </div>
      {item.message ? <p className="mt-3 whitespace-pre-wrap text-sm text-slate-300">{item.message}</p> : null}
      <p className="mt-2 text-[11px] text-slate-500">Requested {stamp(item.created_at)} · Expires {stamp(item.expires_at)}</p>
      {item.status === "pending" ? (
        <div className="mt-3 flex flex-wrap gap-2">
          {direction === "incoming" ? (
            <>
              <button type="button" disabled={busy} onClick={() => void decide(item.id, "approve")} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white disabled:opacity-50">Approve access</button>
              <button type="button" disabled={busy} onClick={() => void decide(item.id, "decline")} className="rounded-lg border border-white/15 px-3 py-2 text-xs font-bold text-slate-200 disabled:opacity-50">Decline</button>
            </>
          ) : (
            <button type="button" disabled={busy} onClick={() => void decide(item.id, "cancel")} className="rounded-lg border border-white/15 px-3 py-2 text-xs font-bold text-slate-200 disabled:opacity-50">Cancel request</button>
          )}
        </div>
      ) : null}
      {direction === "outgoing" && item.status === "approved" ? (
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p className="text-xs font-semibold text-emerald-300">Approved. The host has granted access.</p>
          <button type="button" disabled={busy} onClick={() => void openApprovedRoom(item)} className="rounded-lg bg-[#D7A64A] px-3 py-2 text-xs font-extrabold text-[#17130A] disabled:opacity-50">Open private room</button>
        </div>
      ) : null}
    </article>
  );

  return (
    <main className="mx-auto w-full max-w-5xl space-y-6 px-4 py-8 text-white">
      <header className="space-y-2">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#F5C542]">Private room access</p>
        <h1 className="text-3xl font-black">Private Room Requests</h1>
        <p className="max-w-2xl text-sm leading-relaxed text-slate-400">This is a separate feed from public game requests and challenges. Ask a host for access, or approve or decline requests to your private rooms. Approval does not charge room rent or a player buy-in by itself.</p>
      </header>

      <section className="space-y-3 rounded-2xl border border-white/10 bg-[#0B1220] p-4 sm:p-5">
        <h2 className="text-lg font-bold">Request access to a private room</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="space-y-1 text-xs font-semibold text-slate-300">
            Game
            <select value={game} onChange={(e) => setGame(e.target.value as Game)} className="min-h-11 w-full rounded-lg border border-white/15 bg-[#111827] px-3 text-sm text-white">
              {Object.entries(GAME_NAMES).map(([id, name]) => <option key={id} value={id}>{name}</option>)}
            </select>
          </label>
          <label className="space-y-1 text-xs font-semibold text-slate-300">
            Private room ID
            <input value={roomId} onChange={(e) => setRoomId(e.target.value)} placeholder="Paste the room ID shared by the host" className="min-h-11 w-full rounded-lg border border-white/15 bg-[#111827] px-3 text-sm text-white" />
          </label>
        </div>
        <label className="block space-y-1 text-xs font-semibold text-slate-300">
          Message (optional)
          <input value={message} onChange={(e) => setMessage(e.target.value.slice(0, 280))} maxLength={280} placeholder="Add a short note for the host" className="min-h-11 w-full rounded-lg border border-white/15 bg-[#111827] px-3 text-sm text-white" />
        </label>
        <button type="button" onClick={() => void createRequest()} disabled={busy || !roomId.trim()} className="min-h-11 rounded-lg bg-[#D7A64A] px-4 text-sm font-extrabold text-[#17130A] disabled:cursor-not-allowed disabled:opacity-50">{busy ? "Working…" : "Send access request"}</button>
      </section>

      {error ? <p role="alert" className="rounded-lg border border-red-500/30 bg-red-950/40 p-3 text-sm text-red-200">{error}</p> : null}
      {notice ? <p role="status" className="rounded-lg border border-emerald-500/20 bg-emerald-950/30 p-3 text-sm text-emerald-200">{notice}</p> : null}

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-bold">Requests to your rooms</h2><span className="text-xs text-slate-500">{incoming.filter((r) => r.status === "pending").length} pending</span></div>
          {loading ? <p className="text-sm text-slate-400">Loading…</p> : incoming.length ? incoming.map((item) => card(item, "incoming")) : <p className="rounded-xl border border-dashed border-white/15 p-5 text-sm text-slate-400">No one has requested access to your private rooms.</p>}
        </section>
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2"><h2 className="text-lg font-bold">Your requests</h2><button type="button" onClick={() => void load()} className="text-xs font-semibold text-[#E5B65B]">Refresh</button></div>
          {loading ? <p className="text-sm text-slate-400">Loading…</p> : outgoing.length ? outgoing.map((item) => card(item, "outgoing")) : <p className="rounded-xl border border-dashed border-white/15 p-5 text-sm text-slate-400">You have not requested access to a private room.</p>}
        </section>
      </div>
    </main>
  );
}
