"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { errMsg, get, post, rows, PILLAR_LABEL, type MediaView, type Pillar, type ProfileCard } from "./api";
import { btnPrimary, btnQuiet, Chip, cover, Field, MediaTile, Modal, Notice, Section, Select } from "./ui";

interface Intro {
  id: string; role: "referrer" | "participant"; context: Pillar; note: string; status: string; expiresAt: number; matchId: string | null; myResponse: string | null;
  progress: { aResponded: boolean; bResponded: boolean } | null; referrer: { displayName: string } | null; other: ProfileCard | null; participants: Array<ProfileCard | null> | null;
}
interface Conn { matchId: string; pillar: Pillar; other: { userId: string; displayName: string; age: number; cover: MediaView | null } }

/** Double-consent introductions: nothing is shared and no chat exists until BOTH people accept. The introducer is never added to the chat. */
export function IntroductionsHub() {
  const [items, setItems] = useState<Intro[]>([]);
  const [conns, setConns] = useState<Conn[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ a: "", b: "", context: "love" as Pillar, note: "" });

  const load = useCallback(async () => {
    try { setItems(rows(await get<{ data?: Intro[]; items?: Intro[] }>("introductions"))); } catch (e) { setErr(errMsg(e)); }
  }, []);
  useEffect(() => { void load(); get<{ data?: Conn[]; items?: Conn[] }>("matches").then((r) => setConns(rows(r))).catch(() => undefined); }, [load]);

  async function run(fn: () => Promise<unknown>, done?: string) {
    setErr(null); setOk(null);
    try { await fn(); if (done) setOk(done); await load(); } catch (e) { setErr(errMsg(e)); }
  }
  const pool = conns.filter((c) => c.pillar === form.context);
  const mismatch = form.a && form.a === form.b;

  return (
    <div className="space-y-4">
      <Section title="Introductions" hint="Introduce two people you are connected with. They each decide privately; if both say yes, they get their own chat." action={<button className={btnPrimary} onClick={() => setCreating(true)}>Introduce two people</button>}>
        {err ? <Notice kind="error">{err}</Notice> : null}
        {ok ? <Notice kind="success">{ok}</Notice> : null}
        {items.length === 0 ? <p className="text-sm text-[var(--trc-ink-muted)]">No introductions yet.</p> : null}
        <ul className="space-y-3">
          {items.map((i) => (
            <li key={i.id} className="rounded-xl border border-[var(--trc-border)] p-3">
              <div className="flex flex-wrap items-center gap-1.5"><Chip tone="info">{PILLAR_LABEL[i.context]}</Chip><Chip tone={i.status === "connected" ? "ok" : "plain"}>{i.status}</Chip>{i.role === "referrer" ? <Chip>You introduced</Chip> : null}</div>
              {i.role === "participant" && i.other ? (
                <div className="mt-2 flex items-center gap-3">
                  <MediaTile media={cover(i.other)} name={i.other.displayName} className="h-20 w-20 shrink-0 rounded-xl" />
                  <div className="min-w-0"><p className="font-semibold">{i.other.displayName}, {i.other.age}</p><p className="text-sm text-[var(--trc-ink-soft)]">{i.other.location}</p><p className="text-sm">“{i.note}” <span className="text-xs text-[var(--trc-ink-muted)]">from {i.referrer?.displayName}</span></p></div>
                </div>
              ) : null}
              {i.role === "referrer" ? (
                <div className="mt-2 text-sm"><p>{(i.participants ?? []).map((p) => p?.displayName ?? "Member").join(" and ")}: “{i.note}”</p>{i.progress ? <p className="text-xs text-[var(--trc-ink-muted)]">{Number(i.progress.aResponded) + Number(i.progress.bResponded)} of 2 have responded</p> : null}</div>
              ) : null}
              <div className="mt-2 flex flex-wrap gap-1.5">
                {i.matchId ? <Link href={`/connections/matches/${i.matchId}`} className={btnPrimary}>Open chat</Link> : null}
                {i.role === "participant" && i.status === "pending" && i.myResponse === "pending" ? (<>
                  <button className={btnPrimary} onClick={() => run(() => post(`introductions/${i.id}/respond`, { accept: true }), "Thanks. We will let you know if they accept too.")}>Accept</button>
                  <button className={btnQuiet} onClick={() => run(() => post(`introductions/${i.id}/respond`, { accept: false }))}>Decline</button>
                </>) : null}
                {i.role === "participant" && i.status === "pending" && i.myResponse === "accepted" ? <span className="text-sm text-[var(--trc-ink-muted)]">You accepted. Waiting for them.</span> : null}
                {i.role === "referrer" && i.status === "pending" ? <button className={btnQuiet} onClick={() => run(() => post(`introductions/${i.id}/revoke`))}>Withdraw</button> : null}
              </div>
            </li>
          ))}
        </ul>
      </Section>

      {creating ? (
        <Modal title="Introduce two people" onClose={() => setCreating(false)}>
          <div className="space-y-3">
            <Field label="For"><Select value={form.context} onChange={(v) => setForm({ ...form, context: v as Pillar, a: "", b: "" })} options={(["love", "friends", "nikah"] as Pillar[]).map((p) => ({ value: p, label: PILLAR_LABEL[p] }))} /></Field>
            <Field label="First person"><Select value={form.a} onChange={(v) => setForm({ ...form, a: v })} placeholder="Choose…" options={pool.map((c) => ({ value: c.other.userId, label: c.other.displayName }))} /></Field>
            <Field label="Second person"><Select value={form.b} onChange={(v) => setForm({ ...form, b: v })} placeholder="Choose…" options={pool.map((c) => ({ value: c.other.userId, label: c.other.displayName }))} /></Field>
            <Field label="Why you think they should meet" hint="Both people will see this note."><textarea className="trc-field w-full rounded-xl p-3 text-sm" rows={3} maxLength={400} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} /></Field>
            {mismatch ? <Notice kind="warning">Choose two different people.</Notice> : null}
            {pool.length < 2 ? <Notice kind="info">You need at least two connections in this section to make an introduction.</Notice> : null}
            <button className={btnPrimary} disabled={!form.a || !form.b || Boolean(mismatch) || form.note.trim().length < 3} onClick={() => run(async () => { await post("introductions", { participantA: form.a, participantB: form.b, context: form.context, note: form.note }); setCreating(false); setForm({ a: "", b: "", context: form.context, note: "" }); }, "Introduction sent. Nothing is shared until both accept.")}>Send introduction</button>
          </div>
        </Modal>
      ) : null}
    </div>
  );
}
