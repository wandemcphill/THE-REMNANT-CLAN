"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { del, errMsg, get, patch, post, rows, PILLAR_LABEL, type Pillar, type ProfileCard } from "./api";
import { useConnections } from "./ConnectionsProvider";
import { ProfileDetailModal } from "./ProfileDetailModal";
import { btnPrimary, btnQuiet, Chip, cover, Field, MediaTile, Modal, Notice, Section, Select, VerifiedBadge } from "./ui";

type Priority = "must_have" | "important" | "flexible";
interface Criterion { priority: Priority; min?: number; max?: number; values?: string[]; value?: boolean }
type Criteria = Record<string, Criterion>;
interface Bp { id: string; name: string; pillar: Pillar; criteria: Criteria; threshold: number; status: string; watchEnabled: boolean; watchFrequency: string; watchStatus: string; quietHoursStart: number | null; quietHoursEnd: number | null }
interface Rec { card: ProfileCard; fit: number; matchedCount: number; assessableCount: number; explanation: string; breakdown: Array<{ label: string; priority: Priority; outcome: string }>; undisclosed: number; actionState: string; disclaimer: string }

const DEFS: Array<{ key: string; label: string; kind: "range" | "list" | "bool"; hint?: string; options?: string[] }> = [
  { key: "age", label: "Age", kind: "range" },
  { key: "genders", label: "Gender", kind: "list", options: ["man", "woman", "non_binary"] },
  { key: "country", label: "Country (code, e.g. NG)", kind: "list" },
  { key: "city", label: "City", kind: "list" },
  { key: "religion", label: "Religion", kind: "list", hint: "Only matches people who chose to share it." },
  { key: "smoking", label: "Smoking", kind: "list", options: ["Never", "Socially", "Regularly"] },
  { key: "drinking", label: "Alcohol", kind: "list", options: ["Never", "Socially", "Regularly"] },
  { key: "wantsChildren", label: "Wants children", kind: "list", options: ["Yes", "No", "Open to it", "Not sure yet"] },
  { key: "educationLevel", label: "Education", kind: "list" },
  { key: "heightCm", label: "Height (cm)", kind: "range" },
  { key: "interests", label: "Interests", kind: "list" },
  { key: "languages", label: "Languages", kind: "list" },
  { key: "verifiedOnly", label: "Verified members only", kind: "bool" },
];
const PRI: Array<{ value: Priority; label: string }> = [{ value: "must_have", label: "Must have" }, { value: "important", label: "Important" }, { value: "flexible", label: "Flexible" }];

export function BlueprintHub({ initialOpenId }: { initialOpenId?: string } = {}) {
  const { config } = useConnections();
  const [list, setList] = useState<Bp[]>([]);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [edit, setEdit] = useState<Partial<Bp> | null>(null);
  const [openId, setOpenId] = useState<string | null>(initialOpenId ?? null);
  const load = useCallback(async () => { try { setList(rows(await get<{ items?: Bp[] }>("blueprints"))); } catch (e) { setErr(errMsg(e)); } }, []);
  useEffect(() => { void load(); }, [load]);
  async function run(fn: () => Promise<unknown>, done?: string) { setErr(null); setOk(null); try { await fn(); if (done) setOk(done); await load(); } catch (e) { setErr(errMsg(e)); } }
  const open = list.find((b) => b.id === openId);

  return (
    <div className="space-y-4">
      <Section title="TRC Blueprint" hint="Describe who you are hoping to meet. Blueprint shows members who match what they have chosen to share, and Blueprint Watch tells you when someone new fits." action={<button className={btnPrimary} onClick={() => setEdit({ pillar: "love", threshold: config.blueprint.defaultThreshold, criteria: {}, watchEnabled: false, watchFrequency: "instant" })}>New Blueprint</button>}>
        {err ? <Notice kind="error">{err}</Notice> : null}
        {ok ? <Notice kind="success">{ok}</Notice> : null}
        {list.length === 0 ? <p className="text-sm text-[var(--trc-ink-muted)]">You have no Blueprints yet.</p> : null}
        <ul className="grid gap-3 md:grid-cols-2">
          {list.map((b) => (
            <li key={b.id} className="rounded-xl border border-[var(--trc-border)] p-3">
              <div className="flex flex-wrap items-center gap-1.5"><Chip tone="info">{PILLAR_LABEL[b.pillar]}</Chip><Chip>{b.threshold}%+ fit</Chip>{b.status === "paused" ? <Chip tone="warn">Paused</Chip> : null}{b.watchEnabled ? <Chip tone={b.watchStatus === "active" ? "ok" : "warn"}>Watch {b.watchStatus === "active" ? b.watchFrequency : "paused"}</Chip> : null}</div>
              <h3 className="mt-1 font-semibold">{b.name}</h3>
              <p className="text-xs text-[var(--trc-ink-muted)]">{Object.keys(b.criteria).length} preferences</p>
              <div className="mt-2 flex flex-wrap gap-1.5">
                <button className={btnPrimary} onClick={() => setOpenId(b.id === openId ? null : b.id)}>{b.id === openId ? "Hide matches" : "See matches"}</button>
                <button className={btnQuiet} onClick={() => setEdit(b)}>Edit</button>
                <button className={btnQuiet} onClick={() => run(() => patch(`blueprints/${b.id}`, { status: b.status === "active" ? "paused" : "active" }))}>{b.status === "active" ? "Pause" : "Resume"}</button>
                <button className={btnQuiet} onClick={() => window.confirm("Delete this Blueprint?") && run(() => del(`blueprints/${b.id}`), "Blueprint deleted.")}>Delete</button>
              </div>
            </li>
          ))}
        </ul>
      </Section>
      {open ? <Recommendations bp={open} /> : null}
      {edit ? <Wizard initial={edit} onClose={() => setEdit(null)} onSaved={async (msg) => { setEdit(null); setOk(msg); await load(); }} /> : null}
    </div>
  );
}

function Wizard({ initial, onClose, onSaved }: { initial: Partial<Bp>; onClose: () => void; onSaved: (msg: string) => void }) {
  const { config, me } = useConnections();
  const [name, setName] = useState(initial.name ?? "");
  const [pillar, setPillar] = useState<Pillar>(initial.pillar ?? "love");
  const [criteria, setCriteria] = useState<Criteria>(initial.criteria ?? {});
  const [threshold, setThreshold] = useState(initial.threshold ?? config.blueprint.defaultThreshold);
  const [watch, setWatch] = useState(Boolean(initial.watchEnabled));
  const [freq, setFreq] = useState(initial.watchFrequency ?? "instant");
  const [qs, setQs] = useState<string>(initial.quietHoursStart != null ? String(initial.quietHoursStart) : "");
  const [qe, setQe] = useState<string>(initial.quietHoursEnd != null ? String(initial.quietHoursEnd) : "");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const pillars = (me.profile?.enabledPillars as Pillar[] | undefined) ?? [];

  const setC = (key: string, c: Criterion | null) => setCriteria((cur) => { const n = { ...cur }; if (c) n[key] = c; else delete n[key]; return n; });

  async function save() {
    setBusy(true); setErr(null);
    const body = { name, pillar, criteria, threshold, watchEnabled: watch, watchFrequency: freq, quietHoursStart: qs === "" ? null : Number(qs), quietHoursEnd: qe === "" ? null : Number(qe) };
    try {
      if (initial.id) await patch(`blueprints/${initial.id}`, { name, criteria, threshold, watchEnabled: watch, watchFrequency: freq, quietHoursStart: body.quietHoursStart, quietHoursEnd: body.quietHoursEnd });
      else await post("blueprints", body);
      onSaved("Blueprint saved. We are finding your matches now.");
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }

  return (
    <Modal title={initial.id ? "Edit Blueprint" : "New Blueprint"} onClose={onClose} wide>
      <div className="space-y-4">
        {err ? <Notice kind="error">{err}</Notice> : null}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Name"><input className="trc-field min-h-10 w-full rounded-xl px-3" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} placeholder="My ideal partner" /></Field>
          <Field label="Section"><Select value={pillar} onChange={(v) => setPillar(v as Pillar)} options={pillars.map((p) => ({ value: p, label: PILLAR_LABEL[p] }))} /></Field>
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-semibold">Preferences</legend>
          <p className="text-xs text-[var(--trc-ink-muted)]">“Must have” is a hard rule: anyone who does not clearly meet it, or has not shared it, is left out. Unshared details are never counted as a match.</p>
          {DEFS.map((d) => <CriterionRow key={d.key} def={d} value={criteria[d.key]} religions={config.religions} onChange={(c) => setC(d.key, c)} />)}
        </fieldset>
        <Field label={`Minimum fit: ${threshold}%`}><input type="range" className="w-full" min={config.blueprint.minThreshold} max={config.blueprint.maxThreshold} step={5} value={threshold} onChange={(e) => setThreshold(Number(e.target.value))} /></Field>
        <div className="space-y-2 rounded-xl border border-[var(--trc-border)] p-3">
          <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={watch} onChange={(e) => setWatch(e.target.checked)} /> Blueprint Watch: tell me when a new member matches</label>
          {watch ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="How often"><Select value={freq} onChange={setFreq} options={[{ value: "instant", label: "As it happens" }, { value: "daily", label: "Daily digest" }, { value: "weekly", label: "Weekly digest" }, { value: "off", label: "Off" }]} /></Field>
              <Field label="Quiet from (hour)"><input type="number" min={0} max={23} className="trc-field min-h-10 w-full rounded-xl px-3" value={qs} onChange={(e) => setQs(e.target.value)} /></Field>
              <Field label="Quiet until (hour)"><input type="number" min={0} max={23} className="trc-field min-h-10 w-full rounded-xl px-3" value={qe} onChange={(e) => setQe(e.target.value)} /></Field>
            </div>
          ) : null}
          <p className="text-xs text-[var(--trc-ink-muted)]">Alerts never show anyone’s details. Watch needs Blueprint Plus or Premium.</p>
        </div>
        <button className={btnPrimary} disabled={busy || !name.trim() || Object.keys(criteria).length === 0} onClick={save}>{busy ? "Saving…" : "Save Blueprint"}</button>
      </div>
    </Modal>
  );
}

function CriterionRow({ def, value, onChange, religions }: { def: (typeof DEFS)[number]; value?: Criterion; onChange: (c: Criterion | null) => void; religions: string[] }) {
  const on = Boolean(value);
  const options = def.key === "religion" ? religions : def.options;
  const listText = useMemo(() => (value?.values ?? []).join(", "), [value?.values]);
  return (
    <div className="rounded-xl border border-[var(--trc-border)] p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm font-medium"><input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked ? def.kind === "bool" ? { priority: "important", value: true } : def.kind === "range" ? { priority: "important", min: def.key === "age" ? 25 : 150, max: def.key === "age" ? 40 : 200 } : { priority: "important", values: [] } : null)} /> {def.label}</label>
        {on ? <div className="w-36"><Select value={value!.priority} onChange={(v) => onChange({ ...value!, priority: v as Priority })} options={PRI} /></div> : null}
      </div>
      {on && def.kind === "range" ? (
        <div className="mt-2 flex items-center gap-2 text-sm"><input type="number" className="trc-field min-h-10 w-24 rounded-xl px-3" value={value!.min ?? ""} onChange={(e) => onChange({ ...value!, min: Number(e.target.value) })} aria-label={`${def.label} minimum`} /> to <input type="number" className="trc-field min-h-10 w-24 rounded-xl px-3" value={value!.max ?? ""} onChange={(e) => onChange({ ...value!, max: Number(e.target.value) })} aria-label={`${def.label} maximum`} /></div>
      ) : null}
      {on && def.kind === "list" ? (
        <div className="mt-2 space-y-1.5">
          {options ? <div className="flex flex-wrap gap-1.5">{options.map((o) => { const sel = value!.values?.includes(o); return <Chip key={o} active={sel} tone={sel ? "info" : "plain"} onClick={() => onChange({ ...value!, values: sel ? value!.values!.filter((x) => x !== o) : [...(value!.values ?? []), o] })}>{o}</Chip>; })}</div>
            : <input className="trc-field min-h-10 w-full rounded-xl px-3 text-sm" placeholder="Separate with commas" defaultValue={listText} onBlur={(e) => onChange({ ...value!, values: e.target.value.split(",").map((s) => s.trim()).filter(Boolean) })} />}
          {def.hint ? <p className="text-xs text-[var(--trc-ink-muted)]">{def.hint}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

function Recommendations({ bp }: { bp: Bp }) {
  const [items, setItems] = useState<Rec[]>([]);
  const [meta, setMeta] = useState<{ total: number; limitedByPlan: boolean } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [view, setView] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { const r = await get<{ items: Rec[]; total: number; limitedByPlan: boolean }>(`blueprints/${bp.id}/recommendations`); setItems(r.items); setMeta(r); } catch (e) { setErr(errMsg(e)); }
  }, [bp.id]);
  useEffect(() => { void load(); }, [load]);
  async function act(id: string, action: string) { try { await post(`blueprints/${bp.id}/candidates/${id}`, { action }); await load(); } catch (e) { setErr(errMsg(e)); } }

  return (
    <Section title={`Matches for “${bp.name}”`} hint={meta ? `${meta.total} member${meta.total === 1 ? "" : "s"} fit ${bp.threshold}% or more.` : undefined}>
      {err ? <Notice kind="error">{err}</Notice> : null}
      {meta?.limitedByPlan ? <Notice kind="info">Your plan shows the top matches. <Link className="underline" href="/connections/account">See Blueprint Plus</Link> for more.</Notice> : null}
      {items.length === 0 && !err ? <p className="text-sm text-[var(--trc-ink-muted)]">No one fits yet. We check again whenever someone new joins or updates their profile.</p> : null}
      <ul className="space-y-3">
        {items.map((r) => (
          <li key={r.card.userId} className="flex flex-wrap gap-3 rounded-xl border border-[var(--trc-border)] p-3">
            <MediaTile media={cover(r.card)} name={r.card.displayName} className="h-28 w-24 shrink-0 rounded-xl" />
            <div className="min-w-0 flex-1 space-y-1">
              <p className="flex flex-wrap items-center gap-2 font-semibold">{r.card.displayName}, {r.card.age} {r.card.verified ? <VerifiedBadge /> : null}<Chip tone="ok">{r.fit}% fit</Chip></p>
              <p className="text-sm text-[var(--trc-ink-soft)]">{r.explanation}</p>
              <details className="text-xs"><summary className="cursor-pointer text-[var(--trc-ink-muted)]">Why ({r.matchedCount}/{r.assessableCount} matched{r.undisclosed ? `, ${r.undisclosed} not shared` : ""})</summary>
                <ul className="mt-1 space-y-0.5">{r.breakdown.map((b) => <li key={b.label}>{b.label}: <strong>{b.outcome.replace(/_/g, " ")}</strong> <span className="text-[var(--trc-ink-muted)]">({b.priority.replace(/_/g, " ")})</span></li>)}</ul>
                <p className="mt-1 text-[var(--trc-ink-muted)]">{r.disclaimer}</p></details>
              <div className="flex flex-wrap gap-1.5 pt-1">
                <button className={btnPrimary} onClick={() => setView(r.card.userId)}>View profile</button>
                <button className={btnQuiet} onClick={() => act(r.card.userId, "like")}>Like</button>
                <button className={btnQuiet} onClick={() => act(r.card.userId, "saved")}>Save</button>
                <button className={btnQuiet} onClick={() => act(r.card.userId, "dismissed")}>Not for me</button>
                <button className={btnQuiet} onClick={() => act(r.card.userId, "muted")}>Mute</button>
              </div>
            </div>
          </li>
        ))}
      </ul>
      {view ? <ProfileDetailModal userId={view} pillar={bp.pillar} onClose={() => setView(null)} onChanged={load} /> : null}
    </Section>
  );
}
