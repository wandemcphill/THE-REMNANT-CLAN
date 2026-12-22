"use client";

import { useMemo, useState } from "react";
import { errMsg, post, PILLAR_LABEL, type Pillar } from "./api";
import { useConnections } from "./ConnectionsProvider";
import { btnPrimary, btnQuiet, Chip, Field, MultiPick, Notice, Select, toggle } from "./ui";

const VIS = [
  { value: "discoverable", label: "Discoverable: appear in search" },
  { value: "private_browsing", label: "Private browsing: only people I like or connect with" },
  { value: "request_only", label: "Request only: reachable only through Requests" },
  { value: "completely_hidden", label: "Hidden: nobody can find me" },
];
const GENDERS = [{ value: "man", label: "Man" }, { value: "woman", label: "Woman" }, { value: "non_binary", label: "Non-binary" }];
const visKey = (p: Pillar) => (p === "love" ? "visLove" : p === "friends" ? "visFriends" : "visNikah");

/** Eighteen-plus activation. The date of birth is collected once, stored privately and locked; it is never shown again. */
export function Onboarding() {
  const { config, refresh, me } = useConnections();
  // A simple 18+ declaration is enough for threshold-only features, but Connections also needs
  // the actual age to enforce member-selected age ranges in discovery and matching.
  const ageKnown = Boolean(me.ageStatus?.attested && me.ageStatus.isAdult && me.ageStatus.ageYears !== null);
  const adultDeclarationNeedsAge = Boolean(me.ageStatus?.attested && me.ageStatus.isAdult && me.ageStatus.ageYears === null);
  const firstStep = ageKnown ? 1 : 0;
  const [step, setStep] = useState(firstStep);
  const [dob, setDob] = useState("");
  const [name, setName] = useState("");
  const [gender, setGender] = useState("");
  const [pillars, setPillars] = useState<Pillar[]>([]);
  const [vis, setVis] = useState<Record<Pillar, string>>({ love: "private_browsing", friends: "private_browsing", nikah: "private_browsing" });
  const [country, setCountry] = useState("NG");
  const [region, setRegion] = useState("");
  const [city, setCity] = useState("");
  const [intentions, setIntentions] = useState<string[]>([]);
  const [interestedIn, setInterestedIn] = useState<string[]>([]);
  const [friendCats, setFriendCats] = useState<string[]>([]);
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const c = useMemo(() => config.countries.find((x) => x.code === country), [config, country]);
  const r = useMemo(() => c?.regions.find((x) => x.name === region), [c, region]);
  const maxDob = useMemo(() => { const d = new Date(); d.setFullYear(d.getFullYear() - 18); return d.toISOString().slice(0, 10); }, []);

  const canNext = [
    Boolean(dob) && dob <= maxDob && agreed,
    name.trim().length >= 2 && Boolean(gender),
    pillars.length > 0,
    Boolean(country),
    true,
  ][step];

  async function submit() {
    setBusy(true); setErr(null);
    try {
      await post("activate", {
        dateOfBirth: ageKnown ? "" : dob, displayName: name.trim(), gender, enabledPillars: pillars,
        ...Object.fromEntries(pillars.map((p) => [visKey(p), vis[p]])),
        countryCode: country, stateRegion: region, city,
        romanticIntentions: pillars.includes("love") ? intentions : [], romanticInterestedIn: pillars.includes("love") ? interestedIn : [],
        friendshipCategories: pillars.includes("friends") ? friendCats : [],
      });
      await refresh();
    } catch (e) { setErr(errMsg(e)); } finally { setBusy(false); }
  }

  const steps = ["Age", "About you", "Sections", "Where", "Intentions"];
  return (
    <div className="trc-card mx-auto max-w-xl rounded-2xl p-5 sm:p-6">
      <p className="trc-eyebrow">TRC Connections</p>
      <h1 className="font-display text-2xl font-bold">Set up your Connections profile</h1>
      <div className="mt-4 h-1.5 overflow-hidden rounded-full bg-[var(--trc-surface-2)]" role="progressbar" aria-valuenow={step + 1} aria-valuemin={1} aria-valuemax={steps.length} aria-label={`Step ${step + 1} of ${steps.length}: ${steps[step]}`}>
        <div className="h-full rounded-full bg-[var(--trc-blue)] transition-[width]" style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
      </div>
      <ol className="mt-2 flex flex-wrap gap-1.5 text-xs" aria-label="Steps">
        {steps.map((s, i) => <li key={s}><Chip tone={i === step ? "info" : i < step ? "ok" : "plain"}>{i + 1}. {s}</Chip></li>)}
      </ol>
      <div className="mt-4 space-y-4">
        {step === 0 ? (<>
          <Notice kind="info">{adultDeclarationNeedsAge ? "Your TRC account already has an 18+ declaration. Connections also needs your actual age to apply the age ranges you choose for discovery and matching. Add your date of birth once; it is stored privately and locked." : "Connections is for adults aged 18 and over. Your date of birth is stored privately and used to calculate age ranges for discovery and matching. It is locked once confirmed."}</Notice>
          <Field label="Date of birth"><input type="date" className="trc-field min-h-10 w-full rounded-xl px-3" value={dob} max={maxDob} onChange={(e) => setDob(e.target.value)} /></Field>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /><span>I confirm I am 18 or older and the date of birth above is mine.</span></label>
        </>) : null}
        {step === 1 ? (<>
          <Field label="Display name" hint="Shown to others. Use a first name or nickname."><input className="trc-field min-h-10 w-full rounded-xl px-3" value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="I am"><Select value={gender} onChange={setGender} options={GENDERS} placeholder="Select…" /></Field>
        </>) : null}
        {step === 2 ? (<>
          <p className="text-sm text-[var(--trc-ink-muted)]">Choose where you want to be part of Connections. Each section has its own privacy setting, and new sections start private.</p>
          {(["love", "friends", "nikah"] as Pillar[]).map((p) => (
            <div key={p} className="rounded-xl border border-[var(--trc-border)] p-3">
              <label className="flex items-center gap-2 font-medium"><input type="checkbox" checked={pillars.includes(p)} onChange={() => setPillars((l) => toggle(l, p) as Pillar[])} /> {PILLAR_LABEL[p]}</label>
              {pillars.includes(p) ? <div className="mt-2"><Select value={vis[p]} onChange={(v) => setVis((s) => ({ ...s, [p]: v }))} options={VIS} /></div> : null}
            </div>
          ))}
        </>) : null}
        {step === 3 ? (<>
          <Field label="Country"><Select value={country} onChange={(v) => { setCountry(v); setRegion(""); setCity(""); }} options={config.countries.map((x) => ({ value: x.code, label: x.name }))} /></Field>
          <Field label="State / region"><Select value={region} onChange={(v) => { setRegion(v); setCity(""); }} options={(c?.regions ?? []).map((x) => x.name)} placeholder="Select…" /></Field>
          <Field label="City / area" hint="Only your city is ever shown to others, never an exact location."><Select value={city} onChange={setCity} options={(r?.cities ?? []).map((x) => x.name)} placeholder="Select…" /></Field>
        </>) : null}
        {step === 4 ? (<>
          {pillars.includes("love") ? (<>
            <Field label="Love: what are you open to?"><MultiPick value={intentions} onChange={setIntentions} options={config.categories.relationship.filter((x) => x.active).map((x) => ({ value: x.id, label: x.label }))} /></Field>
            <Field label="Love: interested in"><MultiPick value={interestedIn} onChange={setInterestedIn} options={GENDERS} /></Field>
          </>) : null}
          {pillars.includes("friends") ? <Field label="Friends: what kind of friends?"><MultiPick value={friendCats} onChange={setFriendCats} options={config.categories.friendship.filter((x) => x.active).map((x) => ({ value: x.id, label: x.label }))} /></Field> : null}
          {!pillars.includes("love") && !pillars.includes("friends") ? <p className="text-sm text-[var(--trc-ink-muted)]">Nothing more to choose now. You can add details to your profile next.</p> : null}
        </>) : null}
      </div>
      {err ? <div className="mt-3"><Notice kind="error">{err}</Notice></div> : null}
      <div className="mt-5 flex justify-between gap-2">
        <button type="button" className={btnQuiet} disabled={step <= firstStep || busy} onClick={() => setStep((s) => s - 1)}>Back</button>
        {step < steps.length - 1
          ? <button type="button" className={btnPrimary} disabled={!canNext} onClick={() => setStep((s) => s + 1)}>Continue</button>
          : <button type="button" className={btnPrimary} disabled={busy} onClick={submit}>{busy ? "Setting up…" : "Finish"}</button>}
      </div>
    </div>
  );
}
