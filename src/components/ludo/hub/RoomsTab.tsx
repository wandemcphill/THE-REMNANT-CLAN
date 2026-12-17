"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import type { Difficulty, RulesetId } from "@/lib/games/ludo/types";
import type { PublicConfig } from "@/lib/ludo/client/api";
import type { RoomInviteRecord, RoomRecord } from "@/lib/ludo/types";
import { Card, DIFFICULTIES, ErrorNote, PLAYER_COUNTS, RulesetPicker, Segmented, api, feeLine, rulesetLabel } from "./shared";

type Invite = RoomInviteRecord & { roomName: string; hostName: string };

/** Private rooms: the host pays once (when paid features are on), invites players by TRC ID, and starts the match. */
export function RoomsTab({ config }: { config: PublicConfig | null }) {
  const router = useRouter();
  const [rooms, setRooms] = useState<RoomRecord[]>([]);
  const [invites, setInvites] = useState<Invite[]>([]);
  const [name, setName] = useState("");
  const [ruleset, setRuleset] = useState<RulesetId>("naija");
  const [count, setCount] = useState<number>(4);
  const [aiFill, setAiFill] = useState(false);
  const [difficulty, setDifficulty] = useState<Difficulty>("normal");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api.myRooms();
    if (r.ok) {
      setRooms(r.rooms);
      setInvites(r.invites);
    }
  }, []);

  useEffect(() => {
    void load();
    const id = window.setInterval(() => void load(), 8000);
    return () => window.clearInterval(id);
  }, [load]);

  const create = async () => {
    setBusy(true);
    setError(null);
    const r = await api.createRoom({ name, rulesetId: ruleset, playerCount: count, aiFill, aiDifficulty: aiFill ? difficulty : undefined });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    router.push(`/ludo/room/${encodeURIComponent(r.view.room.id)}`);
  };

  const respond = async (inv: Invite, accept: boolean) => {
    setError(null);
    const r = await api.roomAction(inv.roomId, "respond", { accept });
    if (!r.ok) return setError(r.error);
    if (accept) router.push(`/ludo/room/${encodeURIComponent(inv.roomId)}`);
    else void load();
  };

  const open = rooms.filter((r) => r.status === "lobby" || r.status === "in_progress");

  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card title="Create a private room">
        <ErrorNote message={error} />
        <label className="block text-sm">
          <span className="text-xs text-[var(--trc-ink-muted)]">Room name</span>
          <input className="trc-field mt-1 w-full" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} placeholder="Sunday night table" />
        </label>
        <RulesetPicker value={ruleset} onChange={setRuleset} config={config} />
        <Segmented label="Seats" value={count} options={PLAYER_COUNTS.map((n) => ({ id: n as number, label: `${n} players` }))} onChange={setCount} />
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={aiFill} onChange={(e) => setAiFill(e.target.checked)} />
          Fill empty seats with computer players
        </label>
        {aiFill ? <Segmented label="Computer difficulty" value={difficulty} options={DIFFICULTIES} onChange={setDifficulty} /> : null}
        <p className="text-xs text-[var(--trc-ink-muted)]">{feeLine(config, config?.roomFeeTrc, count, "Room")}</p>
        <button type="button" className="trc-gold-btn min-h-11 rounded-xl px-5 text-sm font-bold" onClick={create} disabled={busy || name.trim().length === 0}>
          Create room
        </button>
      </Card>

      <div className="space-y-5">
        {invites.length > 0 ? (
          <Card title="Invitations">
            <ul className="space-y-2">
              {invites.map((inv) => (
                <li key={inv.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/20 p-3 text-sm">
                  <span>
                    <strong>{inv.roomName}</strong> <span className="text-[var(--trc-ink-muted)]">from {inv.hostName}</span>
                  </span>
                  <span className="flex gap-2">
                    <button type="button" className="trc-gold-btn min-h-9 rounded-xl px-3 text-xs font-bold" onClick={() => respond(inv, true)}>
                      Join
                    </button>
                    <button type="button" className="trc-btn-quiet min-h-9 rounded-xl px-3 text-xs" onClick={() => respond(inv, false)}>
                      Decline
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </Card>
        ) : null}
        <Card title="My rooms">
          {open.length === 0 ? (
            <p className="text-sm text-[var(--trc-ink-muted)]">No open rooms. Create one, or wait for an invitation.</p>
          ) : (
            <ul className="space-y-2">
              {open.map((r) => (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-black/20 p-3 text-sm">
                  <span>
                    <strong>{r.name}</strong>
                    <span className="block text-xs text-[var(--trc-ink-muted)]">
                      {rulesetLabel(r.rulesetId)} · {r.playerCount} players · {r.status === "in_progress" ? "in progress" : "lobby"}
                    </span>
                  </span>
                  <Link
                    href={r.status === "in_progress" && r.matchId ? `/ludo/${encodeURIComponent(r.matchId)}` : `/ludo/room/${encodeURIComponent(r.id)}`}
                    className="trc-btn-primary inline-flex min-h-9 items-center rounded-xl px-3 text-xs font-bold"
                  >
                    {r.status === "in_progress" ? "Rejoin match" : "Open"}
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
