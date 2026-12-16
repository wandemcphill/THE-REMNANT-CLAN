"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, Check, Copy } from "lucide-react";
import { LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";
import { pcApi } from "./api";
import { INPUT_CLASS, Panel } from "./ui";

interface Person { id: string; username: string; displayName: string }
interface RoomView {
  room: {
    id: string;
    name: string;
    code: string;
    status: "waiting" | "ready" | "active" | "completed" | "cancelled" | "expired";
    hostReady: boolean;
    guestReady: boolean;
    guestUserId: string | null;
    arenaMatchId: string | null;
    config: { penaltiesPerTeam: number; shooterCountLimit: number; allowSubstitutions: boolean; environment: { timeOfDay: string; season: string } };
  };
  viewerRole: "host" | "guest";
  host: Person | null;
  guest: Person | null;
  invites: { id: string; status: string; to: Person | null }[];
}

export function RoomLobby({ roomId }: { roomId: string }) {
  const router = useRouter();
  const [view, setView] = useState<RoomView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [username, setUsername] = useState("");
  const [friends, setFriends] = useState<Person[]>([]);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    const r = await pcApi<RoomView>(`/rooms/${roomId}`);
    if (r.ok) {
      setView(r.data);
      setError(null);
    } else setError(r.error);
  }, [roomId]);

  useEffect(() => {
    void load();
    const t = window.setInterval(() => void load(), 3000);
    return () => window.clearInterval(t);
  }, [load]);

  useEffect(() => {
    void (async () => {
      const r = await pcApi<{ friends: Person[] }>("/friends");
      if (r.ok) setFriends(r.data.friends);
    })();
  }, []);

  // Both players move to the match as soon as the host starts it.
  useEffect(() => {
    if (view?.room.status === "active" && view.room.arenaMatchId) router.push(`/penalty-clash/matches/${view.room.arenaMatchId}`);
  }, [view, router]);

  const act = async (action: string, body?: unknown) => {
    setBusy(true);
    setNote(null);
    const r = await pcApi<{ matchId?: string }>(`/rooms/${roomId}/${action}`, { method: "POST", body: body ?? {} });
    setBusy(false);
    if (!r.ok) return setNote(r.error);
    if (action === "start" && r.data.matchId) router.push(`/penalty-clash/matches/${r.data.matchId}`);
    else await load();
  };

  const invite = async (name: string) => {
    if (!name.trim()) return;
    await act("invite", { username: name.trim() });
    setUsername("");
  };

  if (error && !view) return <StatusBanner tone="error" title="Room unavailable" message={error} action={<Link href="/penalty-clash?tab=rooms" className="trc-btn-quiet inline-flex min-h-11 items-center px-4 text-xs">Back to rooms</Link>} />;
  if (!view) return <LoadingSkeleton rows={4} className="rounded-2xl" />;

  const { room } = view;
  const isHost = view.viewerRole === "host";
  const myReady = isHost ? room.hostReady : room.guestReady;
  const open = room.status === "waiting" || room.status === "ready";

  return (
    <div className="space-y-4">
      <Link href="/penalty-clash?tab=rooms" className="inline-flex min-h-11 items-center gap-1.5 text-xs font-semibold text-zinc-300 hover:text-white">
        <ArrowLeft className="h-4 w-4" /> Rooms
      </Link>
      {note ? <StatusBanner tone="error" message={note} /> : null}
      {!open ? <StatusBanner tone="warning" title={`Room ${room.status}`} message="This room is no longer open." /> : null}

      <Panel
        title={room.name}
        subtitle={`${room.config.penaltiesPerTeam} penalties each, up to ${room.config.shooterCountLimit} shooters, ${room.config.environment.timeOfDay} / ${room.config.environment.season}, substitutions ${room.config.allowSubstitutions ? "on" : "off"}. Unrated.`}
        aside={
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard?.writeText(room.code).then(() => {
                setCopied(true);
                window.setTimeout(() => setCopied(false), 1500);
              });
            }}
            className="trc-btn-quiet inline-flex min-h-10 items-center gap-1.5 px-3 font-mono text-sm"
            aria-label="Copy room code"
          >
            {room.code} {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        }
      >
        <ul className="grid gap-2 sm:grid-cols-2">
          <li className="rounded-xl border border-white/10 p-3 text-sm">
            <p className="text-xs uppercase tracking-wider text-zinc-400">Host</p>
            <p className="font-semibold text-[var(--trc-ink)]">{view.host?.displayName ?? "Host"}</p>
            <p className={`text-xs ${room.hostReady ? "text-emerald-300" : "text-zinc-400"}`}>{room.hostReady ? "Ready" : "Not ready"}</p>
          </li>
          <li className="rounded-xl border border-white/10 p-3 text-sm">
            <p className="text-xs uppercase tracking-wider text-zinc-400">Guest</p>
            <p className="font-semibold text-[var(--trc-ink)]">{view.guest?.displayName ?? "Waiting for an opponent"}</p>
            {view.guest ? <p className={`text-xs ${room.guestReady ? "text-emerald-300" : "text-zinc-400"}`}>{room.guestReady ? "Ready" : "Not ready"}</p> : null}
          </li>
        </ul>

        {open && room.guestUserId ? (
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={busy} onClick={() => void act("ready", { ready: !myReady })} className="trc-btn-quiet inline-flex min-h-11 items-center px-4 text-xs">
              {myReady ? "Not ready" : "I am ready"}
            </button>
            {isHost ? (
              <button type="button" disabled={busy || room.status !== "ready"} onClick={() => void act("start")} className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-5 text-xs disabled:opacity-50">
                Start match
              </button>
            ) : null}
          </div>
        ) : null}
        {open && isHost ? (
          <button type="button" disabled={busy} onClick={() => void act("cancel")} className="trc-btn-quiet inline-flex min-h-10 items-center border-rose-400/40 px-3 text-xs text-rose-100">
            Cancel room
          </button>
        ) : null}
      </Panel>

      {open && isHost && !room.guestUserId ? (
        <Panel title="Invite a member" subtitle="Any TRC member can be invited by username. Blocked members cannot be invited.">
          <div className="flex gap-2">
            <input className={INPUT_CLASS} value={username} placeholder="@username" onChange={(e) => setUsername(e.target.value)} aria-label="Member username" />
            <button type="button" disabled={busy || username.trim().length < 2} onClick={() => void invite(username)} className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-4 text-xs disabled:opacity-50">
              Invite
            </button>
          </div>
          {friends.length > 0 ? (
            <div className="space-y-1">
              <p className="text-[11px] uppercase tracking-wider text-zinc-400">Mutual follows</p>
              <div className="flex flex-wrap gap-2">
                {friends.map((f) => (
                  <button key={f.id} type="button" disabled={busy} onClick={() => void invite(f.username)} className="trc-btn-quiet min-h-9 px-3 text-xs">
                    {f.displayName}
                  </button>
                ))}
              </div>
            </div>
          ) : null}
          {view.invites.length > 0 ? (
            <ul className="trc-hairline-list text-xs">
              {view.invites.map((i) => (
                <li key={i.id} className="trc-hairline-item flex items-center justify-between px-2 py-2">
                  <span>{i.to?.displayName ?? "Member"} ({i.status})</span>
                  {i.status === "pending" ? (
                    <button type="button" onClick={() => void pcApi(`/invites/${i.id}`, { method: "POST", body: { action: "revoke" } }).then(load)} className="text-[var(--trc-flame)]">
                      Revoke
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
        </Panel>
      ) : null}
    </div>
  );
}
