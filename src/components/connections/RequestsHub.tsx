"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { errMsg, get, post, qs, rows, type MediaView, type Pillar } from "./api";
import { useConnections } from "./ConnectionsProvider";
import { btnPrimary, btnQuiet, Chip, Field, MediaTile, Modal, Notice, Section, Select, VerifiedBadge } from "./ui";

interface FeedItem { id: string; title: string; description: string; category: string; pillar: Pillar; tier: string; featured: boolean; expiresAt: number; submissionCount: number; messageRequired: boolean; alreadySubmitted: boolean; owner: { userId: string; displayName: string; age: number; verified: boolean; location: string } }
interface MyReq { id: string; title: string; description: string; category: string; pillar: Pillar; status: string; tier: string; submissionCount: number; expiresAt: number | null }
interface Sub { id: string; status: string; message: string; matchId: string | null; submitter: { userId: string; displayName: string; age: number; verified: boolean; location: string; cover: MediaView | null } }
interface MyInterest { id: string; status: string; message: string; matchId: string | null; request: { id: string; title: string; status: string } | null }
type Tab = "browse" | "mine" | "responses";

export function RequestsHub({ focusId }: { focusId?: string } = {}) {
  const { config } = useConnections();
  const [tab, setTab] = useState<Tab>(focusId ? "mine" : "browse");
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [feed, setFeed] = useState<FeedItem[]>([]);
  const [mine, setMine] = useState<MyReq[]>([]);
  const [resp, setResp] = useState<MyInterest[]>([]);
  const [cat, setCat] = useState("");
  const [respondTo, setRespondTo] = useState<FeedItem | null>(null);
  const [message, setMessage] = useState("");
  const [creating, setCreating] = useState(false);
  const [draft, setDraft] = useState({ title: "", description: "", category: "", audience: "any", durationDays: "14", messageRequired: false, mediaPermission: "none" });
  const [manage, setManage] = useState<MyReq | null>(null);
  const [subs, setSubs] = useState<Sub[]>([]);

  const load = useCallback(async () => {
    try {
      if (tab === "browse") setFeed((await get<{ items: FeedItem[] }>(`requests/feed${qs({ category: cat })}`)).items);
      if (tab === "mine") setMine(rows(await get<{ items?: MyReq[] }>("requests")));
      if (tab === "responses") setResp(rows(await get<{ items?: MyInterest[] }>("interests/mine")));
    } catch (e) { setErr(errMsg(e)); }
  }, [tab, cat]);
  useEffect(() => { void load(); }, [load]);

  async function run(fn: () => Promise<unknown>, done?: string) {
    setErr(null); setOk(null);
    try { await fn(); if (done) setOk(done); await load(); } catch (e) { setErr(errMsg(e)); }
  }
  async function openManage(r: MyReq) {
    setManage(r);
    try { setSubs(rows(await get<{ items?: Sub[] }>(`requests/${r.id}/interests`))); } catch (e) { setErr(errMsg(e)); }
  }
  const focused = useRef(false);
  useEffect(() => {
    if (!focusId || focused.current || tab !== "mine") return;
    const r = mine.find((x) => x.id === focusId);
    if (r) { focused.current = true; void openManage(r); }
  }, [focusId, tab, mine]); // eslint-disable-line react-hooks/exhaustive-deps
  const reqCats = config.categories.request.filter((c) => c.active);
  const label = (id: string) => reqCats.find((c) => c.id === id)?.label ?? id;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">{(["browse", "mine", "responses"] as Tab[]).map((t) => <Chip key={t} active={tab === t} tone={tab === t ? "info" : "plain"} onClick={() => setTab(t)}>{t === "browse" ? "Browse requests" : t === "mine" ? "My requests" : "My responses"}</Chip>)}</div>
        <button className={btnPrimary} onClick={() => setCreating(true)}>New request</button>
      </div>
      {err ? <Notice kind="error">{err}</Notice> : null}
      {ok ? <Notice kind="success">{ok}</Notice> : null}

      {tab === "browse" ? (
        <>
          <div className="max-w-xs"><Select value={cat} onChange={setCat} placeholder="All categories" options={reqCats.map((c) => ({ value: c.id, label: c.label }))} /></div>
          {feed.length === 0 ? <Notice kind="info">No open requests match you right now.</Notice> : null}
          <ul className="grid gap-3 md:grid-cols-2">
            {feed.map((r) => (
              <li key={r.id} className="trc-card space-y-2 rounded-2xl p-4">
                <div className="flex flex-wrap items-center gap-1.5"><Chip tone="info">{label(r.category)}</Chip>{r.featured ? <Chip tone="warn">Featured</Chip> : null}</div>
                <h3 className="font-display text-lg font-bold">{r.title}</h3>
                <p className="line-clamp-3 text-sm text-[var(--trc-ink-soft)]">{r.description}</p>
                <p className="flex items-center gap-2 text-xs text-[var(--trc-ink-muted)]">{r.owner.displayName}, {r.owner.age} {r.owner.verified ? <VerifiedBadge /> : null} · {r.owner.location} · {r.submissionCount} responses</p>
                <button className={btnPrimary} disabled={r.alreadySubmitted} onClick={() => { setRespondTo(r); setMessage(""); }}>{r.alreadySubmitted ? "Responded" : "Respond"}</button>
              </li>
            ))}
          </ul>
        </>
      ) : null}

      {tab === "mine" ? (
        <ul className="space-y-3">
          {mine.length === 0 ? <Notice kind="info">You have no requests yet.</Notice> : null}
          {mine.map((r) => (
            <li key={r.id} className="trc-card flex flex-wrap items-center justify-between gap-2 rounded-2xl p-4">
              <div><h3 className="font-semibold">{r.title}</h3><p className="text-xs text-[var(--trc-ink-muted)]"><Chip>{r.status}</Chip> {label(r.category)} · {r.submissionCount} responses</p></div>
              <div className="flex flex-wrap gap-1.5">
                {r.status === "draft" || r.status === "paused" ? <button className={btnPrimary} onClick={() => run(() => post(`requests/${r.id}/publish`), "Request is live.")}>Publish</button> : null}
                {r.status === "published" ? <button className={btnQuiet} onClick={() => run(() => post(`requests/${r.id}/status`, { status: "paused" }))}>Pause</button> : null}
                {["published", "paused"].includes(r.status) ? <button className={btnQuiet} onClick={() => run(() => post(`requests/${r.id}/status`, { status: "completed" }), "Marked complete.")}>Complete</button> : null}
                {["draft", "published", "paused"].includes(r.status) ? <button className={btnQuiet} onClick={() => run(() => post(`requests/${r.id}/status`, { status: "cancelled" }))}>Cancel</button> : null}
                <button className={btnQuiet} onClick={() => openManage(r)}>Responses</button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {tab === "responses" ? (
        <ul className="space-y-2">
          {resp.length === 0 ? <Notice kind="info">You have not responded to any requests.</Notice> : null}
          {resp.map((i) => (
            <li key={i.id} className="trc-card flex flex-wrap items-center justify-between gap-2 rounded-2xl p-3">
              <div><p className="font-medium">{i.request?.title ?? "Request"}</p><p className="text-xs text-[var(--trc-ink-muted)]"><Chip tone={i.status === "accepted" ? "ok" : "plain"}>{i.status.replace(/_/g, " ")}</Chip></p></div>
              <div className="flex gap-1.5">
                {i.matchId ? <Link className={btnPrimary} href={`/connections/matches/${i.matchId}`}>Open chat</Link> : null}
                {["pending", "saved_for_later"].includes(i.status) ? <button className={btnQuiet} onClick={() => run(() => post(`interests/${i.id}/withdraw`))}>Withdraw</button> : null}
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {respondTo ? (
        <Modal title={`Respond to “${respondTo.title}”`} onClose={() => setRespondTo(null)}>
          <Field label={respondTo.messageRequired ? "Message (required)" : "Message (optional)"}><textarea className="trc-field w-full rounded-xl p-3 text-sm" rows={4} maxLength={500} value={message} onChange={(e) => setMessage(e.target.value)} /></Field>
          <p className="mt-2 text-xs text-[var(--trc-ink-muted)]">They will see your public profile. A chat opens only if they accept.</p>
          <button className={`${btnPrimary} mt-3`} onClick={() => run(async () => { await post(`requests/${respondTo.id}/interests`, { message }); setRespondTo(null); }, "Response sent.")}>Send response</button>
        </Modal>
      ) : null}

      {creating ? (
        <Modal title="New request" onClose={() => setCreating(false)}>
          <div className="space-y-3">
            <Field label="Category"><Select value={draft.category} onChange={(v) => setDraft({ ...draft, category: v })} placeholder="Choose…" options={reqCats.map((c) => ({ value: c.id, label: c.label }))} /></Field>
            <Field label="Title"><input className="trc-field min-h-10 w-full rounded-xl px-3" maxLength={120} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
            <Field label="Details"><textarea className="trc-field w-full rounded-xl p-3 text-sm" rows={4} maxLength={1500} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Open to"><Select value={draft.audience} onChange={(v) => setDraft({ ...draft, audience: v })} options={[{ value: "any", label: "Anyone" }, { value: "men", label: "Men" }, { value: "women", label: "Women" }]} /></Field>
              <Field label="Runs for (days)"><input type="number" min={1} max={90} className="trc-field min-h-10 w-full rounded-xl px-3" value={draft.durationDays} onChange={(e) => setDraft({ ...draft, durationDays: e.target.value })} /></Field>
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.messageRequired} onChange={(e) => setDraft({ ...draft, messageRequired: e.target.checked })} /> Require a message with each response</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.mediaPermission === "on_accept"} onChange={(e) => setDraft({ ...draft, mediaPermission: e.target.checked ? "on_accept" : "none" })} /> Reveal my photos to people I accept</label>
            <button className={btnPrimary} disabled={!draft.category || draft.title.trim().length < 3} onClick={() => run(async () => { await post("requests", { ...draft, durationDays: Number(draft.durationDays) }); setCreating(false); setTab("mine"); }, "Saved as a draft. Publish it when you are ready.")}>Save draft</button>
          </div>
        </Modal>
      ) : null}

      {manage ? (
        <Modal title={`Responses: ${manage.title}`} onClose={() => setManage(null)} wide>
          {subs.length === 0 ? <Notice kind="info">No responses yet.</Notice> : null}
          <ul className="space-y-2">
            {subs.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--trc-border)] p-2">
                <MediaTile media={s.submitter.cover} name={s.submitter.displayName} className="h-14 w-14 shrink-0 rounded-lg" />
                <div className="min-w-0 flex-1"><p className="font-semibold">{s.submitter.displayName}, {s.submitter.age} {s.submitter.verified ? <VerifiedBadge /> : null}</p><p className="truncate text-sm text-[var(--trc-ink-soft)]">{s.message || "No message"}</p><Chip>{s.status.replace(/_/g, " ")}</Chip></div>
                <div className="flex flex-wrap gap-1.5">
                  {s.matchId ? <Link href={`/connections/matches/${s.matchId}`} className={btnPrimary}>Chat</Link> : null}
                  {["pending", "saved_for_later"].includes(s.status) ? (<>
                    <button className={btnPrimary} onClick={() => run(async () => { await post(`interests/${s.id}/decide`, { decision: "accepted" }); await openManage(manage); }, "Accepted. A chat is now open.")}>Accept</button>
                    <button className={btnQuiet} onClick={() => run(async () => { await post(`interests/${s.id}/decide`, { decision: "saved_for_later" }); await openManage(manage); })}>Later</button>
                    <button className={btnQuiet} onClick={() => run(async () => { await post(`interests/${s.id}/decide`, { decision: "declined" }); await openManage(manage); })}>Decline</button>
                  </>) : null}
                  {s.status === "declined" ? <button className={btnQuiet} onClick={() => run(async () => { await post(`interests/${s.id}/reopen`); await openManage(manage); })}>Reconsider</button> : null}
                </div>
              </li>
            ))}
          </ul>
        </Modal>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- Friends activities (RSVP list)
interface Act { id: string; title: string; category: string; description: string; city: string; startsAt: number | null; status: string; max: number; going: number; joined: boolean; host: { userId: string; displayName: string } }

export function ActivitiesPanel() {
  const { config } = useConnections();
  const [items, setItems] = useState<Act[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [d, setD] = useState({ title: "", category: "", description: "", startsAt: "", maxParticipants: "6" });
  const cats = config.categories.friendship.filter((c) => c.active);
  const load = useCallback(() => get<{ items: Act[] }>("activities").then((r) => setItems(r.items)).catch((e) => setErr(errMsg(e))), []);
  useEffect(() => { void load(); }, [load]);
  async function run(fn: () => Promise<unknown>) { setErr(null); try { await fn(); await load(); } catch (e) { setErr(errMsg(e)); } }
  return (
    <Section title="Activities" hint="Join a plan or host your own. You only share an RSVP list, never your contact details." action={<button className={btnPrimary} onClick={() => setCreating(true)}>Host an activity</button>}>
      {err ? <Notice kind="error">{err}</Notice> : null}
      {items.length === 0 ? <p className="text-sm text-[var(--trc-ink-muted)]">No open activities in your country yet.</p> : null}
      <ul className="grid gap-3 md:grid-cols-2">
        {items.map((a) => (
          <li key={a.id} className="rounded-xl border border-[var(--trc-border)] p-3">
            <div className="flex items-center gap-1.5"><Chip tone="info">{cats.find((c) => c.id === a.category)?.label ?? a.category}</Chip>{a.status === "full" ? <Chip tone="warn">Full</Chip> : null}</div>
            <h3 className="mt-1 font-semibold">{a.title}</h3>
            <p className="text-sm text-[var(--trc-ink-soft)]">{a.description}</p>
            <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">{a.city} · {a.startsAt ? new Date(a.startsAt).toLocaleString() : "Time to be agreed"} · {a.going}/{a.max} going · hosted by {a.host.displayName}</p>
            <button className={`${a.joined ? btnQuiet : btnPrimary} mt-2`} disabled={!a.joined && a.status !== "open"} onClick={() => run(() => post(`activities/${a.id}/rsvp`, { on: !a.joined }))}>{a.joined ? "Leave" : "I'm in"}</button>
          </li>
        ))}
      </ul>
      {creating ? (
        <Modal title="Host an activity" onClose={() => setCreating(false)}>
          <div className="space-y-3">
            <Field label="Type"><Select value={d.category} onChange={(v) => setD({ ...d, category: v })} placeholder="Choose…" options={cats.map((c) => ({ value: c.id, label: c.label }))} /></Field>
            <Field label="Title"><input className="trc-field min-h-10 w-full rounded-xl px-3" maxLength={120} value={d.title} onChange={(e) => setD({ ...d, title: e.target.value })} /></Field>
            <Field label="Details"><textarea className="trc-field w-full rounded-xl p-3 text-sm" rows={3} maxLength={1000} value={d.description} onChange={(e) => setD({ ...d, description: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="When"><input type="datetime-local" className="trc-field min-h-10 w-full rounded-xl px-3" value={d.startsAt} onChange={(e) => setD({ ...d, startsAt: e.target.value })} /></Field>
              <Field label="Max people"><input type="number" min={2} max={100} className="trc-field min-h-10 w-full rounded-xl px-3" value={d.maxParticipants} onChange={(e) => setD({ ...d, maxParticipants: e.target.value })} /></Field>
            </div>
            <button className={btnPrimary} disabled={!d.category || d.title.trim().length < 3} onClick={() => run(async () => { await post("activities", { ...d, startsAt: d.startsAt ? new Date(d.startsAt).getTime() : undefined, maxParticipants: Number(d.maxParticipants) }); setCreating(false); })}>Create</button>
          </div>
        </Modal>
      ) : null}
    </Section>
  );
}