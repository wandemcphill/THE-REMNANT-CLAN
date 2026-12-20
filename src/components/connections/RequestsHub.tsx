"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ApiError, errMsg, get, post, qs, rows, type MediaView, type Pillar } from "./api";
import { useConnections } from "./ConnectionsProvider";
import { btnPrimary, btnQuiet, Chip, Field, MediaTile, Modal, Notice, Section, Select, VerifiedBadge } from "./ui";

interface FeedItem { id: string; title: string; description: string; category: string; pillar: Pillar; tier: string; featured: boolean; expiresAt: number; submissionCount: number; messageRequired: boolean; alreadySubmitted: boolean; eventPlace?: string; eventWhen?: "weekend" | "month" | "date" | null; eventAt?: number | null; owner: { userId: string; displayName: string; age: number; verified: boolean; location: string } }
interface MyReq { id: string; title: string; description: string; category: string; pillar: Pillar; status: string; tier: string; submissionCount: number; expiresAt: number | null; eventPlace?: string; eventWhen?: string | null }
interface Sub { id: string; status: string; message: string; matchId: string | null; submitter: { userId: string; displayName: string; age: number; verified: boolean; location: string; cover: MediaView | null } }
interface MyInterest { id: string; status: string; message: string; matchId: string | null; request: { id: string; title: string; status: string; category?: string } | null }
type Tab = "browse" | "mine" | "responses";
const isEvent = (id?: string) => !!id?.startsWith("req_event_");
const whenLabel = (when?: string | null, at?: number | null) => when === "weekend" ? "This weekend" : when === "month" ? "This month" : when === "date" && at ? new Date(at).toLocaleDateString("en-GB", { timeZone: "Africa/Lagos", day: "numeric", month: "short" }) : "";
function suggestTitle(category: string, place: string, when: string) {
  const bit = when === "month" ? "this month" : when === "date" ? "on this date" : "this weekend";
  const where = place.trim();
  if (category === "req_event_travel") return `Looking for travel buddies to ${where}`.slice(0, 120);
  if (category === "req_event_club") return `Who is up to club ${bit}${where ? ` at ${where}` : ""}`.slice(0, 120);
  if (category === "req_event_rave") return `Looking for a rave at ${where} ${bit}`.slice(0, 120);
  if (category === "req_event_party") return `Looking for a party at ${where} ${bit}`.slice(0, 120);
  return `Looking for a hangout at ${where} ${bit}`.slice(0, 120);
}

export function RequestsHub({ focusId, events = false }: { focusId?: string; events?: boolean } = {}) {
  const { config, me } = useConnections();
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
  const [when, setWhen] = useState("");
  const [place, setPlace] = useState("");
  const [products, setProducts] = useState<Array<{ code: string; name: string; priceTrc: number }>>([]);
  const [purchasesOn, setPurchasesOn] = useState<boolean | null>(null);
  const payKeys = useRef<Record<string, string>>({});
  const [draft, setDraft] = useState({ title: "", description: "", category: "", audience: "any", durationDays: "14", messageRequired: false, mediaPermission: "none", publicPreview: false, eventPlace: "", eventWhen: "weekend", eventOn: "", tier: "standard" });
  const [manage, setManage] = useState<MyReq | null>(null);
  const [subs, setSubs] = useState<Sub[]>([]);

  const load = useCallback(async () => {
    try {
      if (tab === "browse") setFeed((await get<{ items: FeedItem[] }>(`requests/feed${qs(events ? { events: "1", category: cat, eventWhen: when, place } : { category: cat })}`)).items);
      if (tab === "mine") setMine(rows(await get<{ items?: MyReq[] }>("requests")));
      if (tab === "responses") setResp(rows(await get<{ items?: MyInterest[] }>("interests/mine")));
    } catch (e) { setErr(errMsg(e)); }
  }, [tab, cat, events, when, place]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!events) return;
    get<{ purchasesEnabled?: boolean; items?: Array<{ code: string; name: string; priceTrc: number }> }>("products")
      .then((r) => { setProducts(rows(r)); setPurchasesOn(Boolean(r.purchasesEnabled)); })
      .catch(() => undefined);
  }, [events]);

  async function payForEvent(code: "event_standard" | "event_featured") {
    let catalog = products;
    let on = purchasesOn;
    if (on == null) {
      const r = await get<{ purchasesEnabled?: boolean; items?: Array<{ code: string; name: string; priceTrc: number }> }>("products");
      catalog = rows(r);
      on = Boolean(r.purchasesEnabled);
      setProducts(catalog);
      setPurchasesOn(on);
    }
    if (!on) throw new ApiError(503, "purchases_disabled", "Your first event is free. Extra listings and featured placement are not on sale yet.");
    const product = catalog.find((p) => p.code === code);
    if (!product) throw new ApiError(404, "not_found", "That listing is not on sale right now.");
    if (!window.confirm(`Pay ${product.priceTrc} TRC for ${product.name}? This is charged from your TRC Coin balance.`)) {
      throw new ApiError(402, "cancelled", "Payment cancelled.");
    }
    payKeys.current[code] ??= crypto.randomUUID();
    await post("purchases", { productCode: code, idempotencyKey: payKeys.current[code] });
    delete payKeys.current[code];
  }

  async function withEventPayment(fn: () => Promise<unknown>) {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await fn();
        return;
      } catch (e) {
        const code = e instanceof ApiError && e.code === "event_limit" ? "event_standard" : e instanceof ApiError && e.code === "entitlement_required" ? "event_featured" : null;
        if (!code || attempt === 2) throw e;
        await payForEvent(code);
      }
    }
  }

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
  const reqCats = config.categories.request.filter((c) => c.active && (events ? isEvent(c.id) : !isEvent(c.id)));
  const selectedCat = reqCats.find((c) => c.id === draft.category);
  const canPublicPreview = Boolean(selectedCat && !selectedCat.adultOnly && draft.audience === "any");
  const friendsEnabled = ((me.profile?.enabledPillars as string[] | undefined) ?? []).includes("friends");
  const priceOf = (code: string) => products.find((p) => p.code === code)?.priceTrc;
  const label = (id: string) => config.categories.request.find((c) => c.id === id)?.label ?? id;
  const myRows = mine.filter((r) => events === isEvent(r.category));
  const myResponses = resp.filter((i) => events === isEvent(i.request?.category));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-1.5">{(["browse", "mine", "responses"] as Tab[]).map((t) => <Chip key={t} active={tab === t} tone={tab === t ? "info" : "plain"} onClick={() => setTab(t)}>{t === "browse" ? (events ? "Browse events" : "Browse requests") : t === "mine" ? (events ? "My events" : "My requests") : "My responses"}</Chip>)}</div>
        <button className={btnPrimary} onClick={() => setCreating(true)}>{events ? "Post an event" : "New request"}</button>
      </div>
      {events ? <p className="text-sm text-[var(--trc-ink-muted)]">Say what you want to do, where, and when. A hangout at Lekki Conservation Centre this weekend, a rave or a club night, or travel buddies to Senegal. Your first live event is free. {purchasesOn === false ? "Extra listings and featured placement are not on sale yet." : `An Event listing${priceOf("event_standard") != null ? ` (${priceOf("event_standard")} TRC)` : ""} lets you keep three live events for 14 days. Featured placement${priceOf("event_featured") != null ? ` is ${priceOf("event_featured")} TRC for 7 days` : " is sold separately"}. Both come off your TRC Coin balance.`} A paid post never skips blocks, age, or privacy. People respond to you, and a chat opens only if you accept.</p> : <p className="text-sm text-[var(--trc-ink-muted)]">Looking for a hangout, a rave, a club night, or travel buddies? <Link className="font-semibold underline" href="/connections/events">Post it on Events</Link>.</p>}
      {events && !friendsEnabled ? <Notice kind="info">Posting an event uses your <strong>Friends</strong> section. <Link className="font-semibold underline" href="/connections/profile">Turn on Friends in My profile</Link> before hosting.</Notice> : null}
      {err ? <Notice kind="error">{err}</Notice> : null}
      {ok ? <Notice kind="success">{ok}</Notice> : null}

      {tab === "browse" ? (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <Select value={cat} onChange={setCat} placeholder={events ? "All events" : "All categories"} options={reqCats.map((c) => ({ value: c.id, label: c.label }))} />
            {events ? <Select value={when} onChange={setWhen} placeholder="Any time" options={[{ value: "weekend", label: "This weekend" }, { value: "month", label: "This month" }, { value: "date", label: "A chosen date" }]} /> : null}
            {events ? <input className="trc-field min-h-10 w-full rounded-xl px-3" placeholder="Place, such as Lekki or Senegal" value={place} onChange={(e) => setPlace(e.target.value)} /> : null}
          </div>
          {feed.length === 0 ? <Notice kind="info">{events ? "No open events match you right now." : "No open requests match you right now."}</Notice> : null}
          <ul className="grid gap-3 md:grid-cols-2">
            {feed.map((r) => (
              <li key={r.id} className="trc-card space-y-2 rounded-2xl p-4">
                <div className="flex flex-wrap items-center gap-1.5"><Chip tone="info">{label(r.category)}</Chip>{r.featured ? <Chip tone="warn">Featured</Chip> : null}</div>
                <h3 className="font-display text-lg font-bold">{r.title}</h3>
                {r.eventPlace ? <p className="text-sm font-medium text-[var(--trc-ink)]">{[whenLabel(r.eventWhen, r.eventAt), r.eventPlace].filter(Boolean).join(" · ")}</p> : null}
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
          {myRows.length === 0 ? <Notice kind="info">{events ? "You have not posted an event yet." : "You have no requests yet."}</Notice> : null}
          {myRows.map((r) => (
            <li key={r.id} className="trc-card flex flex-wrap items-center justify-between gap-2 rounded-2xl p-4">
              <div><h3 className="font-semibold">{r.title}</h3><p className="text-xs text-[var(--trc-ink-muted)]"><Chip>{r.status}</Chip> {label(r.category)}{r.eventPlace ? ` · ${r.eventPlace}` : ""} · {r.submissionCount} responses</p></div>
              <div className="flex flex-wrap gap-1.5">
                {r.status === "draft" || r.status === "paused" ? <button className={btnPrimary} onClick={() => run(() => events ? withEventPayment(() => post(`requests/${r.id}/publish`)) : post(`requests/${r.id}/publish`), events ? "Your event is live." : "Request is live.")}>Publish</button> : null}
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
          {myResponses.length === 0 ? <Notice kind="info">{events ? "You have not responded to any events." : "You have not responded to any requests."}</Notice> : null}
          {myResponses.map((i) => (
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
        <Modal title={events ? "Post an event" : "New request"} onClose={() => setCreating(false)}>
          <div className="space-y-3">
            <Field label={events ? "What" : "Category"}><Select value={draft.category} onChange={(v) => { const nextCat = reqCats.find((c) => c.id === v); setDraft({ ...draft, category: v, publicPreview: nextCat && !nextCat.adultOnly && draft.audience === "any" ? draft.publicPreview : false }); }} placeholder="Choose…" options={reqCats.map((c) => ({ value: c.id, label: c.label }))} /></Field>
            {events ? (
              <>
                <Field label="Where" hint="A venue, area, or destination. Lekki Conservation Centre, or Senegal."><input className="trc-field min-h-10 w-full rounded-xl px-3" maxLength={120} value={draft.eventPlace} onChange={(e) => setDraft({ ...draft, eventPlace: e.target.value })} /></Field>
                <Field label="When"><Select value={draft.eventWhen} onChange={(v) => setDraft({ ...draft, eventWhen: v })} options={[{ value: "weekend", label: "This weekend" }, { value: "month", label: "This month" }, { value: "date", label: "A specific date" }]} /></Field>
                {draft.eventWhen === "date" ? <Field label="Date"><input type="date" className="trc-field min-h-10 w-full rounded-xl px-3" value={draft.eventOn} onChange={(e) => setDraft({ ...draft, eventOn: e.target.value })} /></Field> : null}
              </>
            ) : null}
            <Field label="Title" hint={events ? "Leave this blank and we will write one from the place and time." : undefined}><input className="trc-field min-h-10 w-full rounded-xl px-3" maxLength={120} value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} /></Field>
            <Field label="Details"><textarea className="trc-field w-full rounded-xl p-3 text-sm" rows={4} maxLength={1500} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Open to"><Select value={draft.audience} onChange={(v) => setDraft({ ...draft, audience: v, publicPreview: v === "any" ? draft.publicPreview : false })} options={[{ value: "any", label: "Anyone" }, { value: "men", label: "Men" }, { value: "women", label: "Women" }]} /></Field>
              {events ? null : <Field label="Runs for (days)"><input type="number" min={1} max={90} className="trc-field min-h-10 w-full rounded-xl px-3" value={draft.durationDays} onChange={(e) => setDraft({ ...draft, durationDays: e.target.value })} /></Field>}
            </div>
            {events ? null : <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.messageRequired} onChange={(e) => setDraft({ ...draft, messageRequired: e.target.checked })} /> Require a message with each response</label>}
            {events ? (
              <Field label="Listing">
                <Select value={draft.tier} onChange={(v) => setDraft({ ...draft, tier: v })} options={[
                  { value: "standard", label: `Standard${products.find((p) => p.code === "event_standard") ? ` · extra listings ${products.find((p) => p.code === "event_standard")!.priceTrc} TRC` : ""}` },
                  { value: "featured", label: `Featured${products.find((p) => p.code === "event_featured") ? ` · ${products.find((p) => p.code === "event_featured")!.priceTrc} TRC` : ""}` },
                ]} />
              </Field>
            ) : null}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.mediaPermission === "on_accept"} onChange={(e) => setDraft({ ...draft, mediaPermission: e.target.checked ? "on_accept" : "none" })} /> Reveal my photos to people I accept</label>
            {canPublicPreview ? (
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={draft.publicPreview} onChange={(e) => setDraft({ ...draft, publicPreview: e.target.checked })} />
                <span>Show in public Connections previews (only title, city/area, timing and response count — never your profile)</span>
              </label>
            ) : null}
            {events ? <p className="text-xs text-[var(--trc-ink-muted)]">The first live standard event is free. An extra listing or featured placement asks you to pay in TRC Coin before it goes live. The same products are on <Link className="underline" href="/connections/account">Account</Link>.</p> : null}
            <button className={btnPrimary} disabled={!draft.category || (events ? draft.eventPlace.trim().length < 2 || (draft.eventWhen === "date" && !draft.eventOn) : draft.title.trim().length < 3)} onClick={() => run(async () => {
              if (events) {
                const title = draft.title.trim() || suggestTitle(draft.category, draft.eventPlace, draft.eventWhen);
                const body = { category: draft.category, title, description: draft.description, audience: draft.audience, eventPlace: draft.eventPlace, eventWhen: draft.eventWhen, eventOn: draft.eventWhen === "date" ? draft.eventOn : undefined, mediaPermission: draft.mediaPermission, publicPreview: canPublicPreview && draft.publicPreview, tier: draft.tier };
                await withEventPayment(() => post("events", body));
              } else {
                await post("requests", { ...draft, publicPreview: canPublicPreview && draft.publicPreview, durationDays: Number(draft.durationDays) });
              }
              setCreating(false); setTab("mine");
            }, events ? "Your event is live." : "Saved as a draft. Publish it when you are ready.")}>{events ? (draft.tier === "featured" ? "Post featured" : "Post") : "Save draft"}</button>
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
  const [d, setD] = useState({ title: "", category: "", description: "", startsAt: "", maxParticipants: "6", publicPreview: false });
  const cats = config.categories.friendship.filter((c) => c.active);
  const load = useCallback(() => get<{ items: Act[] }>("activities").then((r) => setItems(r.items)).catch((e) => setErr(errMsg(e))), []);
  useEffect(() => { void load(); }, [load]);
  async function run(fn: () => Promise<unknown>) { setErr(null); try { await fn(); await load(); } catch (e) { setErr(errMsg(e)); } }
  return (
    <Section title="Activities" hint="Join a plan or host your own. You only share an RSVP list, never your contact details. To look for a hangout, rave, club night, or travel buddies, post on Events." action={<button className={btnPrimary} onClick={() => setCreating(true)}>Host an activity</button>}>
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
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={d.publicPreview} onChange={(e) => setD({ ...d, publicPreview: e.target.checked })} />
              <span>Show in public Connections previews (only title, city and timing — never your name)</span>
            </label>
            <button className={btnPrimary} disabled={!d.category || d.title.trim().length < 3} onClick={() => run(async () => { await post("activities", { ...d, startsAt: d.startsAt ? new Date(d.startsAt).getTime() : undefined, maxParticipants: Number(d.maxParticipants) }); setCreating(false); })}>Create</button>
          </div>
        </Modal>
      ) : null}
    </Section>
  );
}