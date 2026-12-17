"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { EmptyState, LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";
import { pcApi } from "./api";
import { Field, INPUT_CLASS, Panel, PriceTag, SELECT_CLASS, type ScreenProps } from "./ui";

interface RoomsData {
  rooms: { id: string; name: string; code: string; status: string; hostUserId: string; guestUserId: string | null }[];
  history: { id: string; name: string; status: string }[];
  invites: { id: string; roomId: string; roomName: string; hostName: string; roomOpen: boolean }[];
}

export function RoomsScreen({ config, paid, refreshConfig, go }: ScreenProps) {
  const [data, setData] = useState<RoomsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("Friday penalties");
  const [penalties, setPenalties] = useState(config.penaltiesPerTeamDefault);
  const [shooters, setShooters] = useState(5);
  const [subs, setSubs] = useState(true);
  const [timeOfDay, setTimeOfDay] = useState("night");
  const [season, setSeason] = useState("summer");
  const [code, setCode] = useState("");
  const [note, setNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await pcApi<RoomsData>("/rooms");
    if (r.ok) setData(r.data);
    else setError(r.error);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const quote = config.quotes.room;

  const create = () =>
    paid.request<{ room: { id: string } }>({
      category: "private_room",
      title: `Private room "${name.trim()}"`,
      description: `A private two-player room with ${penalties} penalties each. You pay once to host; guests join free.`,
      amount: quote.amount,
      pricingVersion: quote.pricingVersion,
      run: (p) =>
        pcApi("/rooms", {
          method: "POST",
          body: {
            ...p,
            name,
            config: { penaltiesPerTeam: penalties, shooterCountLimit: shooters, allowSubstitutions: subs, environment: { timeOfDay, season } },
          },
        }),
      onSuccess: (res) => {
        refreshConfig();
        go(`/penalty-clash/rooms/${res.room.id}`);
      },
    });

  const joinByCode = async () => {
    setNote(null);
    const r = await pcApi<{ room: { id: string } }>("/rooms/join", { method: "POST", body: { code } });
    if (!r.ok) return setNote(r.error);
    go(`/penalty-clash/rooms/${r.data.room.id}`);
  };

  const respond = async (inviteId: string, action: "accept" | "decline") => {
    setNote(null);
    const r = await pcApi<{ room: { id: string } | null }>(`/invites/${inviteId}`, { method: "POST", body: { action } });
    if (!r.ok) return setNote(r.error);
    if (action === "accept" && r.data.room) go(`/penalty-clash/rooms/${r.data.room.id}`);
    else void load();
  };

  if (error) return <StatusBanner tone="error" title="Rooms unavailable" message={error} />;
  if (!data) return <LoadingSkeleton rows={4} className="rounded-2xl" />;

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      {note ? <div className="lg:col-span-2"><StatusBanner tone="error" message={note} /></div> : null}
      {paid.error ? <div className="lg:col-span-2"><StatusBanner tone="error" message={paid.error} /></div> : null}

      <Panel title="Create a private room" subtitle="Invite a member by username or share the room code. Friend rooms are unrated." aside={<PriceTag quote={quote} />}>
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2">
            <Field label="Room name">
              <input className={INPUT_CLASS} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
            </Field>
          </div>
          <Field label="Penalties each">
            <select className={SELECT_CLASS} value={penalties} onChange={(e) => setPenalties(Number(e.target.value))}>
              {[1, 3, 5, 7, 10].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </Field>
          <Field label="Shooters per team">
            <select className={SELECT_CLASS} value={shooters} onChange={(e) => setShooters(Number(e.target.value))}>
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>{n}</option>
              ))}
            </select>
          </Field>
          <Field label="Time of day">
            <select className={SELECT_CLASS} value={timeOfDay} onChange={(e) => setTimeOfDay(e.target.value)}>
              <option value="morning">Morning</option>
              <option value="day">Day</option>
              <option value="night">Night</option>
            </select>
          </Field>
          <Field label="Season">
            <select className={SELECT_CLASS} value={season} onChange={(e) => setSeason(e.target.value)}>
              <option value="summer">Summer</option>
              <option value="winter">Winter</option>
            </select>
          </Field>
          <label className="col-span-2 flex items-center gap-2 text-sm text-[var(--trc-ink)]">
            <input type="checkbox" checked={subs} onChange={(e) => setSubs(e.target.checked)} /> Allow substitutions
          </label>
        </div>
        <button type="button" onClick={create} disabled={paid.busy || name.trim().length < 2} className="trc-gold-btn inline-flex min-h-11 items-center rounded-xl px-5 text-xs disabled:opacity-50">
          {quote.amount > 0 ? "Review and create" : "Create room"}
        </button>
      </Panel>

      <div className="space-y-4">
        <Panel title="Join with a code">
          <div className="flex gap-2">
            <input className={INPUT_CLASS} value={code} maxLength={6} placeholder="ABC123" onChange={(e) => setCode(e.target.value.toUpperCase())} aria-label="Room code" />
            <button type="button" onClick={() => void joinByCode()} disabled={code.length !== 6} className="trc-btn-quiet inline-flex min-h-11 items-center px-4 text-xs disabled:opacity-50">
              Join
            </button>
          </div>
        </Panel>

        <Panel title="Invitations">
          {data.invites.length === 0 ? (
            <EmptyState variant="inline" eyebrow="Invites" title="No pending invitations" />
          ) : (
            <ul className="trc-hairline-list text-sm">
              {data.invites.map((i) => (
                <li key={i.id} className="trc-hairline-item flex flex-wrap items-center justify-between gap-2 px-2 py-2.5">
                  <span>
                    <strong className="text-[var(--trc-ink)]">{i.hostName}</strong> invited you to {i.roomName}
                  </span>
                  <span className="flex gap-2">
                    <button type="button" disabled={!i.roomOpen} onClick={() => void respond(i.id, "accept")} className="trc-gold-btn min-h-9 rounded-lg px-3 text-xs disabled:opacity-40">Accept</button>
                    <button type="button" onClick={() => void respond(i.id, "decline")} className="trc-btn-quiet min-h-9 px-3 text-xs">Decline</button>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>

        <Panel title="Your rooms">
          {data.rooms.length === 0 ? (
            <EmptyState variant="inline" eyebrow="Rooms" title="No open rooms" description="Create one or join with a code." />
          ) : (
            <ul className="trc-hairline-list text-sm">
              {data.rooms.map((r) => (
                <li key={r.id} className="trc-hairline-item flex items-center justify-between gap-2 px-2 py-2.5">
                  <span className="text-[var(--trc-ink)]">{r.name} <span className="font-mono text-xs text-[var(--trc-ink-muted)]">{r.code}</span></span>
                  <Link href={`/penalty-clash/rooms/${r.id}`} className="text-xs font-semibold text-[var(--trc-flame)]">Open ({r.status})</Link>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </div>
  );
}
