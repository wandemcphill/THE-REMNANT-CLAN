"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Trash2 } from "lucide-react";
import { del, errMsg, get, patch, post, put, rows, upload, type MediaView, type Pillar } from "./api";
import { useConnections } from "./ConnectionsProvider";
import { VideoRecorder } from "./VideoRecorder";
import { QUESTION_SEED } from "@/lib/connections/data/questions";
import { btnPrimary, btnQuiet, Chip, Field, MediaTile, MultiPick, Notice, Section, Select } from "./ui";

const VIS = [
  { value: "discoverable", label: "Discoverable" },
  { value: "private_browsing", label: "Private browsing" },
  { value: "request_only", label: "Request only" },
  { value: "completely_hidden", label: "Hidden" },
];
const visKey = (p: Pillar) => (p === "love" ? "visLove" : p === "friends" ? "visFriends" : "visNikah");
const csv = (s: string) => s.split(",").map((x) => x.trim()).filter(Boolean);
const INTEREST_CHOICES = QUESTION_SEED.find((q) => q.id === "int-activities")?.options ?? [];
function toggleCsv(current: string, label: string, max = 20) {
  const items = csv(current);
  const at = items.findIndex((x) => x.toLowerCase() === label.toLowerCase());
  if (at >= 0) items.splice(at, 1);
  else if (items.length < max) items.push(label);
  return items.join(", ");
}
type P = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function useRun(refresh: () => Promise<void>) {
  const [msg, setMsg] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const run = useCallback(async (fn: () => Promise<unknown>, done = "Saved.") => {
    setBusy(true); setMsg(null);
    try { await fn(); await refresh(); setMsg({ kind: "success", text: done }); } catch (e) { setMsg({ kind: "error", text: errMsg(e) }); } finally { setBusy(false); }
  }, [refresh]);
  return { run, msg, busy };
}

export function MyProfileHub() {
  const { me, refresh } = useConnections();
  const p = (me.profile ?? {}) as P;
  const { run, msg, busy } = useRun(refresh);
  const pillars = (p.enabledPillars ?? []) as Pillar[];

  return (
    <div className="space-y-4">
      {msg ? <Notice kind={msg.kind}>{msg.text}</Notice> : null}
      <Section title="Profile strength" hint="A fuller profile gets better matches."><div className="h-2 overflow-hidden rounded-full bg-[var(--trc-surface-2)]" role="progressbar" aria-valuenow={p.completionScore ?? 0} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completeness"><div className="h-full bg-[var(--trc-blue)]" style={{ width: `${p.completionScore ?? 0}%` }} /></div><p className="mt-1 text-xs text-[var(--trc-ink-muted)]">{p.completionScore ?? 0}% complete · Age {me.age} (from your locked date of birth)</p></Section>
      <Basics p={p} run={run} busy={busy} />
      <Privacy p={p} pillars={pillars} run={run} busy={busy} />
      <Details p={p} sensitive={(me.sensitive ?? {}) as P} run={run} busy={busy} />
      <Photos run={run} busy={busy} />
      <Section title="Video introduction"><IntroVideoPanel onChanged={refresh} /></Section>
      <Questionnaire />
      <Contact whatsapp={me.whatsapp} run={run} busy={busy} />
      <Verification status={me.verification ?? null} verified={Boolean(me.verified)} run={run} busy={busy} />
      <Lifecycle p={p} run={run} busy={busy} />
    </div>
  );
}

type RunFn = ReturnType<typeof useRun>["run"];
interface Sub { run: RunFn; busy: boolean }

function Basics({ p, run, busy }: Sub & { p: P }) {
  const { config } = useConnections();
  const [f, setF] = useState({ displayName: p.displayName ?? "", headline: p.headline ?? "", bio: p.bio ?? "", interests: (p.interests ?? []).join(", "), languages: (p.languages ?? []).join(", "), countryCode: p.countryCode ?? "", stateRegion: p.stateRegion ?? "", city: p.city ?? "" });
  const c = config.countries.find((x) => x.code === f.countryCode);
  const r = c?.regions.find((x) => x.name === f.stateRegion);
  return (
    <Section title="About you">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Display name"><input className="trc-field min-h-10 w-full rounded-xl px-3" maxLength={40} value={f.displayName} onChange={(e) => setF({ ...f, displayName: e.target.value })} /></Field>
        <Field label="Headline"><input className="trc-field min-h-10 w-full rounded-xl px-3" maxLength={120} value={f.headline} onChange={(e) => setF({ ...f, headline: e.target.value })} /></Field>
        <div className="sm:col-span-2"><Field label="About me" hint="Do not include phone numbers, social handles or addresses."><textarea className="trc-field w-full rounded-xl p-3 text-sm" rows={4} maxLength={1200} value={f.bio} onChange={(e) => setF({ ...f, bio: e.target.value })} /></Field></div>
        <div className="sm:col-span-2">
          <Field label="Interests" hint="Tap a suggestion or type your own, separated by commas. Up to 20.">
            <input className="trc-field min-h-10 w-full rounded-xl px-3" value={f.interests} onChange={(e) => setF({ ...f, interests: e.target.value })} />
          </Field>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {INTEREST_CHOICES.map((label) => (
              <Chip key={label} active={csv(f.interests).some((x) => x.toLowerCase() === label.toLowerCase())} onClick={() => setF({ ...f, interests: toggleCsv(f.interests, label) })}>{label}</Chip>
            ))}
          </div>
        </div>
        <Field label="Languages" hint="Separated by commas"><input className="trc-field min-h-10 w-full rounded-xl px-3" value={f.languages} onChange={(e) => setF({ ...f, languages: e.target.value })} /></Field>
        <Field label="Country"><Select value={f.countryCode} onChange={(v) => setF({ ...f, countryCode: v, stateRegion: "", city: "" })} options={config.countries.map((x) => ({ value: x.code, label: x.name }))} placeholder="Select…" /></Field>
        <Field label="State / region"><Select value={f.stateRegion} onChange={(v) => setF({ ...f, stateRegion: v, city: "" })} options={(c?.regions ?? []).map((x) => x.name)} placeholder="Select…" /></Field>
        <Field label="City / area"><Select value={f.city} onChange={(v) => setF({ ...f, city: v })} options={(r?.cities ?? []).map((x) => x.name)} placeholder="Select…" /></Field>
      </div>
      <button className={`${btnPrimary} mt-3`} disabled={busy || f.displayName.trim().length < 2} onClick={() => run(() => {
        const { countryCode, stateRegion, city, ...rest } = f;
        return patch("profile", { ...rest, interests: csv(f.interests), languages: csv(f.languages), ...(countryCode ? { countryCode, stateRegion, city } : {}) });
      })}>Save</button>
    </Section>
  );
}

function Privacy({ p, pillars, run, busy }: Sub & { p: P; pillars: Pillar[] }) {
  const { config } = useConnections();
  const [enabled, setEnabled] = useState<string[]>(pillars);
  const [vis, setVis] = useState<Record<string, string>>({ visLove: p.visLove, visFriends: p.visFriends, visNikah: p.visNikah });
  const [intent, setIntent] = useState<string[]>(p.romanticIntentions ?? []);
  const [into, setInto] = useState<string[]>(p.romanticInterestedIn ?? []);
  const [fc, setFc] = useState<string[]>(p.friendshipCategories ?? []);
  const [flags, setFlags] = useState({ showDistance: p.showDistance !== false, allowIntroductions: p.allowIntroductions !== false, photoMode: p.photoMode ?? "normal" });
  const [snooze, setSnooze] = useState("");
  return (
    <Section title="Privacy and what you are open to" hint="Each section has its own visibility. Only “Discoverable” appears in search.">
      <div className="space-y-3">
        {(["love", "friends", "nikah"] as Pillar[]).map((pl) => (
          <div key={pl} className="grid items-center gap-2 sm:grid-cols-[160px_1fr]">
            <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={enabled.includes(pl)} onChange={() => setEnabled((l) => (l.includes(pl) ? l.filter((x) => x !== pl) : [...l, pl]))} /> {pl[0].toUpperCase() + pl.slice(1)}</label>
            {enabled.includes(pl) ? <Select value={vis[visKey(pl)] ?? "private_browsing"} onChange={(v) => setVis({ ...vis, [visKey(pl)]: v })} options={VIS} /> : <span className="text-xs text-[var(--trc-ink-muted)]">Off</span>}
          </div>
        ))}
        {enabled.includes("love") ? (<><Field label="Love: open to"><MultiPick value={intent} onChange={setIntent} options={config.categories.relationship.filter((c) => c.active).map((c) => ({ value: c.id, label: c.label }))} /></Field>
          <Field label="Love: interested in"><MultiPick value={into} onChange={setInto} options={[{ value: "man", label: "Men" }, { value: "woman", label: "Women" }, { value: "non_binary", label: "Non-binary" }]} /></Field></>) : null}
        {enabled.includes("friends") ? <Field label="Friends: looking for"><MultiPick value={fc} onChange={setFc} options={config.categories.friendship.filter((c) => c.active).map((c) => ({ value: c.id, label: c.label }))} /></Field> : null}
        <Field label="Photos" hint="Face blur and silhouette are applied by our servers, so the original is never sent to people who should not see it."><Select value={flags.photoMode} onChange={(v) => setFlags({ ...flags, photoMode: v })} options={[{ value: "normal", label: "Show my photos" }, { value: "face_blurred", label: "Blur my face until I reveal" }, { value: "silhouette", label: "Show a silhouette until I reveal" }]} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={flags.showDistance} onChange={(e) => setFlags({ ...flags, showDistance: e.target.checked })} /> Show approximate distance</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={flags.allowIntroductions} onChange={(e) => setFlags({ ...flags, allowIntroductions: e.target.checked })} /> Let my connections introduce me to others</label>
      </div>
      <button className={`${btnPrimary} mt-3`} disabled={busy || enabled.length === 0} onClick={() => run(() => patch("profile", { enabledPillars: enabled, ...vis, romanticIntentions: intent, romanticInterestedIn: into, friendshipCategories: fc, ...flags }))}>Save privacy</button>
      <div className="mt-4 flex flex-wrap items-end gap-2 border-t border-[var(--trc-border)] pt-3">
        <Field label="Take a break"><Select value={snooze} onChange={setSnooze} placeholder="Choose…" options={[{ value: "3", label: "3 days" }, { value: "7", label: "1 week" }, { value: "30", label: "30 days" }]} /></Field>
        <button className={btnQuiet} disabled={busy || !snooze} onClick={() => run(() => post("profile/snooze", { days: Number(snooze) }), "You are hidden for now.")}>Snooze</button>
        <button className={btnQuiet} disabled={busy} onClick={() => run(() => post("profile/snooze", { days: null }), "Snooze ended.")}>End snooze</button>
      </div>
    </Section>
  );
}

const ATTR_FIELDS: Array<[string, string]> = [["occupation", "Occupation"], ["industry", "Industry"], ["educationLevel", "Education"], ["nationality", "Nationality"], ["maritalStatus", "Marital status"], ["wantsChildren", "Wants children"], ["smoking", "Smoking"], ["drinking", "Alcohol"], ["relocation", "Open to relocating"], ["longDistance", "Long distance"], ["complexion", "Complexion"], ["bodyBuild", "Build"]];
const NIKAH_FIELDS: Array<[string, string]> = [["tradition", "Tradition"], ["practiceLevel", "Level of practice"], ["prayerExpectation", "Prayer expectation"], ["marriageTimeline", "Marriage timeline"], ["familyInvolvement", "Family involvement"]];

function Details({ p, sensitive, run, busy }: Sub & { p: P; sensitive: P }) {
  const { config } = useConnections();
  const [a, setA] = useState<P>(p.attributes ?? {});
  const [n, setN] = useState<P>(p.nikah ?? {});
  const [s, setS] = useState({ religion: sensitive.religion ?? "", denomination: sensitive.denomination ?? "", ethnicity: sensitive.ethnicity ?? "", discloseReligion: Boolean(sensitive.discloseReligion), discloseEthnicity: Boolean(sensitive.discloseEthnicity) });
  const nikahOn = (p.enabledPillars ?? []).includes("nikah");
  return (
    <Section title="More about you" hint="Everything here is optional. Details are only used when you share them, and never guessed from your photos.">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {ATTR_FIELDS.map(([k, l]) => <Field key={k} label={l}><input className="trc-field min-h-10 w-full rounded-xl px-3" maxLength={60} value={a[k] ?? ""} onChange={(e) => setA({ ...a, [k]: e.target.value })} /></Field>)}
        <Field label="Height (cm)"><input type="number" min={100} max={250} className="trc-field min-h-10 w-full rounded-xl px-3" value={a.heightCm ?? ""} onChange={(e) => setA({ ...a, heightCm: e.target.value ? Number(e.target.value) : undefined })} /></Field>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <Field label="Religion"><Select value={s.religion} onChange={(v) => setS({ ...s, religion: v })} options={config.religions} placeholder="Prefer not to say" /></Field>
        <Field label="Denomination (optional)"><input className="trc-field min-h-10 w-full rounded-xl px-3" maxLength={60} value={s.denomination} onChange={(e) => setS({ ...s, denomination: e.target.value })} /></Field>
        <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={s.discloseReligion} onChange={(e) => setS({ ...s, discloseReligion: e.target.checked })} /> Show my religion on my profile</label>
        <Field label="Ethnicity"><Select value={s.ethnicity} onChange={(v) => setS({ ...s, ethnicity: v })} options={config.ethnicities} placeholder="Prefer not to say" /></Field>
        <label className="flex items-center gap-2 text-sm sm:self-end"><input type="checkbox" checked={s.discloseEthnicity} onChange={(e) => setS({ ...s, discloseEthnicity: e.target.checked })} /> Show my ethnicity on my profile</label>
      </div>
      {nikahOn ? <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{NIKAH_FIELDS.map(([k, l]) => <Field key={k} label={`Nikah: ${l}`}><input className="trc-field min-h-10 w-full rounded-xl px-3" maxLength={60} value={n[k] ?? ""} onChange={(e) => setN({ ...n, [k]: e.target.value })} /></Field>)}</div> : null}
      <button className={`${btnPrimary} mt-3`} disabled={busy} onClick={() => run(() => patch("profile", { attributes: a, nikah: n, sensitive: { ...s, religion: s.religion || null, ethnicity: s.ethnicity || null, denomination: s.denomination || null } }))}>Save details</button>
    </Section>
  );
}

type OwnMedia = MediaView & { moderationStatus: string };
function useOwnMedia() {
  const [items, setItems] = useState<OwnMedia[]>([]);
  const load = useCallback(async () => { try { setItems(rows(await get<{ items?: OwnMedia[] }>("me/media"))); } catch { /* shown by caller */ } }, []);
  useEffect(() => { void load(); }, [load]);
  return { items, load };
}

function Photos({ run, busy }: Sub) {
  const { items, load } = useOwnMedia();
  const [album, setAlbum] = useState(false);
  const photos = items.filter((m) => m.kind === "photo");
  async function add(file: File | null) {
    if (!file) return;
    await run(async () => { const f = new FormData(); f.set("file", file); f.set("isPrivateAlbum", album ? "1" : "0"); await upload("media/photo", f); await load(); }, "Photo uploaded. It will be visible once approved.");
  }
  return (
    <Section title="Photos" hint="Up to 10 photos. New photos are reviewed before others can see them. Originals stay private.">
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-5">
        {photos.map((m) => (
          <li key={m.id} className="space-y-1">
            <MediaTile media={m} name="Your photo" className="aspect-square rounded-lg" />
            <div className="flex flex-wrap items-center gap-1 text-[11px]"><Chip tone={m.moderationStatus === "approved" ? "ok" : m.moderationStatus === "rejected" ? "warn" : "plain"}>{m.moderationStatus}</Chip>{m.isPrimary ? <Chip tone="info">Main</Chip> : null}{m.isPrivateAlbum ? <Chip>Private</Chip> : null}</div>
            <div className="flex gap-1">
              {!m.isPrimary && !m.isPrivateAlbum ? <button className={`${btnQuiet} !min-h-8 !px-2 text-xs`} disabled={busy} onClick={() => run(async () => { await post(`media/${m.id}/primary`); await load(); })}>Make main</button> : null}
              <button className={`${btnQuiet} !min-h-8 !px-2`} aria-label="Remove photo" disabled={busy} onClick={() => run(async () => { await del(`media/${m.id}`); await load(); }, "Photo removed.")}><Trash2 className="h-3.5 w-3.5" /></button>
            </div>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <label className={`${btnPrimary} cursor-pointer`}>Add a photo<input type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" disabled={busy || photos.length >= 10} onChange={(e) => { void add(e.target.files?.[0] ?? null); e.target.value = ""; }} /></label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={album} onChange={(e) => setAlbum(e.target.checked)} /> Add to my private album (only shown to people I reveal it to)</label>
      </div>
    </Section>
  );
}

function IntroVideoPanel({ onChanged }: { onChanged: () => Promise<void> }) {
  const { items, load } = useOwnMedia();
  const intro = items.find((m) => m.isIntro);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="space-y-3">
      {err ? <Notice kind="error">{err}</Notice> : null}
      {intro ? (
        <div className="space-y-2">
          {intro.url ? <video className="aspect-video w-full max-w-md rounded-xl bg-black" controls playsInline preload="metadata" poster={intro.posterUrl ?? undefined} src={intro.url} aria-label="Your video introduction" /> : null}
          <p className="text-xs text-[var(--trc-ink-muted)]">Status: <strong>{intro.moderationStatus}</strong>. Others can watch it once it is approved.</p>
          <button className={btnQuiet} onClick={async () => { try { await del(`media/${intro.id}`); await load(); await onChanged(); } catch (e) { setErr(errMsg(e)); } }}>Remove and re-record</button>
        </div>
      ) : <VideoRecorder onUploaded={() => { void load(); void onChanged(); }} />}
    </div>
  );
}

interface Q { id: string; category: string; type: string; prompt: string; options: string[]; min: number | null; max: number | null; canBeDealbreaker: boolean }
function Questionnaire() {
  const [qs, setQs] = useState<Q[]>([]);
  const [ans, setAns] = useState<Record<string, { value: unknown; isDealbreaker: boolean }>>({});
  const [dirty, setDirty] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  useEffect(() => {
    Promise.all([get<{ data?: Q[]; items?: Q[] }>("questions"), get<{ data?: Array<{ questionId: string; value: unknown; isDealbreaker: boolean }>; items?: Array<{ questionId: string; value: unknown; isDealbreaker: boolean }> }>("answers")])
      .then(([q, a]) => { setQs(rows(q)); setAns(Object.fromEntries(rows(a).map((x) => [x.questionId, { value: x.value, isDealbreaker: x.isDealbreaker }]))); })
      .catch((e) => setMsg({ kind: "error", text: errMsg(e) }));
  }, []);
  const groups = useMemo(() => { const m = new Map<string, Q[]>(); for (const q of qs) m.set(q.category, [...(m.get(q.category) ?? []), q]); return [...m.entries()]; }, [qs]);
  const set = (id: string, patchv: Partial<{ value: unknown; isDealbreaker: boolean }>) => { setAns((a) => ({ ...a, [id]: { value: a[id]?.value ?? null, isDealbreaker: a[id]?.isDealbreaker ?? false, ...patchv } })); setDirty((d) => new Set(d).add(id)); };
  async function save() {
    try {
      const answers = [...dirty].map((id) => ({ questionId: id, value: ans[id]?.value ?? null, isDealbreaker: ans[id]?.isDealbreaker ?? false })).filter((a) => a.value !== "");
      await put("answers", { answers }); setDirty(new Set()); setMsg({ kind: "success", text: "Answers saved." });
    } catch (e) { setMsg({ kind: "error", text: errMsg(e) }); }
  }
  return (
    <Section title="Compatibility questions" hint="Answer what you like, including first dates, family, work, love language, interests such as dancing, raves, the gym, track and field, the arcade, the beach and video games, the kinds of video games you play, and the series, films, music and genres you enjoy. Discover can filter on these answers. Someone who has not answered is not treated as a match. A dealbreaker removes you from each other’s results, and nobody ever sees which answers were dealbreakers.">
      {msg ? <Notice kind={msg.kind}>{msg.text}</Notice> : null}
      <div className="space-y-4">
        {groups.map(([cat, list]) => (
          <details key={cat} className="rounded-xl border border-[var(--trc-border)] p-3"><summary className="cursor-pointer text-sm font-semibold">{cat} <span className="font-normal text-[var(--trc-ink-muted)]">({list.filter((q) => ans[q.id]?.value != null).length}/{list.length})</span></summary>
            <div className="mt-3 space-y-3">
              {list.map((q) => {
                const v = ans[q.id]?.value;
                return (
                  <div key={q.id} className="space-y-1">
                    <p className="text-sm font-medium">{q.prompt}</p>
                    {["single_choice", "a_or_b"].includes(q.type) ? <MultiPick options={q.options.map((o) => ({ value: o, label: o }))} value={typeof v === "string" ? [v] : []} onChange={(l) => set(q.id, { value: l[l.length - 1] ?? null })} /> : null}
                    {q.type === "multiple_choice" ? <MultiPick options={q.options.map((o) => ({ value: o, label: o }))} value={Array.isArray(v) ? (v as string[]) : []} onChange={(l) => set(q.id, { value: l.length ? l : null })} /> : null}
                    {q.type === "yes_no" ? <MultiPick options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No" }]} value={v === true ? ["yes"] : v === false ? ["no"] : []} onChange={(l) => set(q.id, { value: l.length ? l[l.length - 1] === "yes" : null })} /> : null}
                    {["rating_scale", "numeric"].includes(q.type) ? <input type="number" min={q.min ?? undefined} max={q.max ?? undefined} className="trc-field min-h-10 w-28 rounded-xl px-3" value={v == null ? "" : String(v)} onChange={(e) => set(q.id, { value: e.target.value === "" ? null : Number(e.target.value) })} /> : null}
                    {["short_text", "long_text"].includes(q.type) ? <textarea className="trc-field w-full rounded-xl p-2 text-sm" rows={q.type === "long_text" ? 3 : 1} maxLength={q.type === "long_text" ? 800 : 160} value={typeof v === "string" ? v : ""} onChange={(e) => set(q.id, { value: e.target.value })} /> : null}
                    {q.canBeDealbreaker && v != null ? <label className="flex items-center gap-2 text-xs text-[var(--trc-ink-muted)]"><input type="checkbox" checked={ans[q.id]?.isDealbreaker ?? false} onChange={(e) => set(q.id, { isDealbreaker: e.target.checked })} /> This is a dealbreaker for me</label> : null}
                  </div>
                );
              })}
            </div>
          </details>
        ))}
      </div>
      <button className={`${btnPrimary} mt-3`} disabled={dirty.size === 0} onClick={save}>Save answers</button>
    </Section>
  );
}

function Contact({ whatsapp, run, busy }: Sub & { whatsapp?: { set: boolean; masked: string | null } }) {
  const [n, setN] = useState("");
  return (
    <Section title="WhatsApp" hint="Never shown on your profile. You can share it with one match at a time, from that chat, and turn it off again whenever you like.">
      <p className="text-sm">{whatsapp?.set ? `Saved: ${whatsapp.masked}` : "No number saved."}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <input className="trc-field min-h-10 w-56 rounded-xl px-3" placeholder="+2348012345678" inputMode="tel" value={n} onChange={(e) => setN(e.target.value)} />
        <button className={btnPrimary} disabled={busy || !n.trim()} onClick={() => run(async () => { await post("profile/whatsapp", { number: n.trim() }); setN(""); })}>Save number</button>
        {whatsapp?.set ? <button className={btnQuiet} disabled={busy} onClick={() => run(() => post("profile/whatsapp", { number: null }), "Number removed and all sharing switched off.")}>Remove</button> : null}
      </div>
    </Section>
  );
}

const VERIFICATION_STATUS_META: Record<
  string,
  { label: string; tone: "ok" | "info" | "warn" | "plain"; help: string }
> = {
  not_started: {
    label: "Not started",
    tone: "plain",
    help: "Verify with ID and a quick selfie to earn your verified badge.",
  },
  pending: {
    label: "Verification in progress",
    tone: "info",
    help: "Your verification session is open. Complete the check or refresh after returning.",
  },
  manual_review: {
    label: "Manual review required",
    tone: "warn",
    help: "Our safety team is reviewing your verification request.",
  },
  verified: {
    label: "Verified",
    tone: "ok",
    help: "Your identity badge is active on Connections.",
  },
  rejected: {
    label: "Declined",
    tone: "warn",
    help: "Verification was declined. You may start a new check or request a manual review.",
  },
  failed: {
    label: "Declined",
    tone: "warn",
    help: "Verification could not be completed. You may try again or request a manual review.",
  },
  expired: {
    label: "Verification expired",
    tone: "plain",
    help: "Your previous verification session expired. Start a fresh check to continue.",
  },
};

function Verification({ status, verified, run, busy }: Sub & { status: string | null; verified: boolean }) {
  const [note, setNote] = useState("");
  const [callbackChecked, setCallbackChecked] = useState(false);

  useEffect(() => {
    if (callbackChecked || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("verification") === "callback") {
      setCallbackChecked(true);
      void run(() => post("verification/refresh"), "Checked verification status.");
    }
  }, [callbackChecked, run]);

  const key = verified ? "verified" : status && VERIFICATION_STATUS_META[status] ? status : "not_started";
  const meta = VERIFICATION_STATUS_META[key];

  return (
    <Section title="Identity verification" hint="Verified members earn an identity badge. Face blur and silhouette privacy modes are available to all Connections members.">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span>Status:</span>
        <Chip tone={meta.tone}>{meta.label}</Chip>
        {!verified && status === "pending" ? (
          <button
            type="button"
            className={btnQuiet}
            disabled={busy}
            onClick={() => run(() => post("verification/refresh"), "Checked verification status.")}
          >
            Refresh status
          </button>
        ) : null}
      </div>
      <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">{meta.help}</p>
      {!verified ? (
        <div className="mt-3 space-y-3">
          <button className={btnPrimary} disabled={busy} onClick={() => run(async () => { const r = await post<{ url?: string }>("verification/start"); if (r.url) window.location.assign(r.url); }, "Redirecting to verification…")}>
            {status === "rejected" || status === "failed" || status === "expired" ? "Try verification again" : "Verify with ID and a quick selfie"}
          </button>
          <details className="text-sm"><summary className="cursor-pointer text-[var(--trc-ink-muted)]">Can’t use that? Ask for a manual review</summary>
            <div className="mt-2 space-y-2"><textarea className="trc-field w-full rounded-xl p-2 text-sm" rows={2} maxLength={400} placeholder="Tell our team why you need a manual review" value={note} onChange={(e) => setNote(e.target.value)} />
              <button className={btnQuiet} disabled={busy || note.trim().length < 5} onClick={() => run(() => post("verification/manual", { note }), "Request sent. Our team will review it.")}>Request manual review</button></div></details>
        </div>
      ) : null}
    </Section>
  );
}

function Lifecycle({ p, run, busy }: Sub & { p: P }) {
  const suspended = p.status === "suspended";
  const deleted = p.status === "deleted";
  return (
    <Section title="Pause or leave Connections">
      {suspended ? <Notice kind="warning">Your profile is suspended by moderators. Contact support if you believe this is an error.</Notice> : null}
      {deleted ? <Notice kind="info">This Connections profile has been deleted. Your TRC account remains active.</Notice> : null}
      {!deleted ? (
        <div className="flex flex-wrap gap-2">
          {p.status === "deactivated" ? (
            <button className={btnPrimary} disabled={busy} onClick={() => run(() => post("profile/status", { mode: "reactivate" }), "Welcome back.")}>Reactivate</button>
          ) : !suspended ? (
            <button className={btnQuiet} disabled={busy} onClick={() => window.confirm("Hide your profile and close your Requests?") && run(() => post("profile/status", { mode: "deactivate" }), "Your profile is hidden.")}>Deactivate</button>
          ) : null}
          {!suspended ? (
            <button className={btnQuiet} disabled={busy} onClick={() => window.confirm("Delete your Connections profile? This cannot be undone. Your TRC account is not affected.") && run(() => post("profile/status", { mode: "delete" }), "Your Connections profile was deleted.")}>Delete Connections profile</button>
          ) : null}
        </div>
      ) : null}
    </Section>
  );
}
