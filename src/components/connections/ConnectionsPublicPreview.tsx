"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { CalendarDays, Compass, Handshake, Heart, Lock, Moon, Radar, ShieldCheck, Users } from "lucide-react";
import { btnPrimary, btnQuiet, Chip, Notice } from "./ui";

export type PublicSection = "home" | "love" | "friends" | "requests" | "events" | "nikah" | "introductions" | "blueprint";

interface Listing {
  id: string; kind: string; title: string; categoryLabel: string; city: string; eventPlace: string | null;
  eventWhen: string | null; eventAt: number | null; startsAt: number | null; maxParticipants: number | null; responseCount: number;
}
interface Sample { id: string; title: string; subtitle: string; city: string; badges: string[]; summary: string; sampleLabel: string }
interface Preview {
  enabled: boolean;
  stats: { publicEventsCount: number; publicRequestsCount: number; publicActivitiesCount: number; supportedCitiesCount: number };
  livePublicEvents: Listing[]; livePublicRequests: Listing[]; livePublicActivities: Listing[];
  sampleCards: Record<string, Sample[]>;
}

export type Eligibility = "guest" | "needs_activation" | "underage" | "conflict" | "members_only" | "unavailable";

export const SECTION_META: Record<PublicSection, { title: string; Icon: typeof Heart; intro: string; how: string[]; privacy: string; action: string; needs18: boolean }> = {
  home: { title: "Connections", Icon: Compass, intro: "Meet people intentionally for love, friendship, Nikah and community events, on your existing TRC account.", how: ["Explore every section below without signing in", "Sign in only when you want to take part", "Confirm 18+ once, privately, and never be asked again on TRC"], privacy: "Nothing about real members is shown publicly unless the host chose to publish a listing.", action: "Get started", needs18: false },
  love: { title: "Love", Icon: Heart, intro: "Adult relationship discovery built on consent: you choose who can see you.", how: ["Pick Discoverable, Private browsing, Request only or Hidden", "Like someone; chat opens only on a mutual match", "Chats are text-only. Photos are never sent in DMs"], privacy: "No member profiles are shown to visitors or under-18s. The cards below are samples.", action: "Activate Love", needs18: true },
  friends: { title: "Friends", Icon: Users, intro: "Find friends and join local activities, kept separate from Love and Nikah.", how: ["Choose friendship interests", "Host or RSVP to activities with a seat cap", "City-level location only"], privacy: "Friends visibility is independent of every other section.", action: "Activate Friends", needs18: true },
  requests: { title: "Requests", Icon: Compass, intro: "Post who you hope to meet; interested members send a short note and you decide.", how: ["Draft, publish, pause or close a request", "Responders write a message; you accept or decline", "Chat opens only when you accept"], privacy: "Only requests whose owner opted into public preview are shown, with no names or profiles.", action: "Post a request", needs18: true },
  events: { title: "Events", Icon: CalendarDays, intro: "Hangouts, nights out and community meetups hosted by members.", how: ["Browse events hosts chose to list publicly", "RSVP or message a host after signing in", "Exact venues are shared only after approval"], privacy: "Public events show title, area, timing and response count only.", action: "RSVP to events", needs18: true },
  nikah: { title: "Nikah", Icon: Moon, intro: "Marriage-minded introductions, with an optional Wali who can view approved items and advise.", how: ["Create a private Nikah profile", "Invite a Wali with limited scopes", "Every Wali action is audit-logged"], privacy: "Private marriage profiles and Wali details are never shown to visitors.", action: "Activate Nikah", needs18: true },
  introductions: { title: "Introductions", intro: "Introduce two people you know. Both must accept before anything connects.", Icon: Handshake, how: ["Suggest two connected members", "Each person accepts or declines privately", "30-day cooldown prevents repeats"], privacy: "No introduction records are visible to anyone outside the people involved.", action: "Make an introduction", needs18: true },
  blueprint: { title: "Blueprint", Icon: Radar, intro: "Describe who you hope to meet and get alerts when strong fits appear.", how: ["Set must-haves, dealbreakers and a fit threshold", "Optional watch alerts: instant, daily or weekly", "Criteria stay private"], privacy: "Compatibility results are never shown publicly.", action: "Save a Blueprint", needs18: true },
};

const SECTION_SAMPLES: Record<PublicSection, string> = { home: "love", love: "love", friends: "friends", requests: "requests", events: "events", nikah: "nikah", introductions: "introductions", blueprint: "blueprint" };
const NAV: PublicSection[] = ["love", "friends", "requests", "events", "nikah", "introductions", "blueprint"];

function when(l: Listing) {
  if (l.eventAt) return new Date(l.eventAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  if (l.startsAt) return new Date(l.startsAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
  return l.eventWhen === "weekend" ? "This weekend" : l.eventWhen === "month" ? "This month" : "Open";
}

export function ParticipationCta({ section, eligibility, nextPath, onActivate }: { section: PublicSection; eligibility: Eligibility; nextPath: string; onActivate?: () => void }) {
  const meta = SECTION_META[section];
  const enc = encodeURIComponent(nextPath);
  let body: ReactNode;
  if (eligibility === "guest") {
    body = (<>
      <p className="text-sm">Taking part needs a free TRC account{meta.needs18 ? " and a one-time private 18+ confirmation" : ""}. You will return here afterwards.</p>
      <div className="flex flex-wrap gap-2">
        <Link href={`/auth?mode=login&next=${enc}`} className={btnPrimary}>Sign in to continue</Link>
        <Link href={`/auth?mode=register&next=${enc}`} className={btnQuiet}>Create free account</Link>
      </div></>);
  } else if (eligibility === "underage") {
    body = <Notice kind="warning">This section is for adults aged 18 and over. Previews stay open to you.</Notice>;
  } else if (eligibility === "conflict") {
    body = <Notice kind="warning">Your date-of-birth records need a quick staff review before adult features unlock. <Link className="underline" href="/help">Contact support</Link>.</Notice>;
  } else if (eligibility === "members_only") {
    body = <Notice kind="info">Connections participation is available to standard TRC member accounts.</Notice>;
  } else if (eligibility === "unavailable") {
    body = <Notice kind="info">Connections participation is not open on this deployment yet. You can still explore every feature preview below.</Notice>;
  } else {
    body = (<><p className="text-sm">You are signed in. Activate Connections to take part. If you already confirmed your age on TRC you will not be asked again.</p>
      <button type="button" className={btnPrimary} onClick={onActivate}>{meta.action}</button></>);
  }
  return <div className="trc-card space-y-3 rounded-2xl border border-[#A78BFA]/30 p-4" data-testid="participation-cta">{body}</div>;
}

export function ConnectionsPublicPreview({ section, eligibility, nextPath, onActivate }: { section: PublicSection; eligibility: Eligibility; nextPath: string; onActivate?: () => void }) {
  const [data, setData] = useState<Preview | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    fetch("/api/connections/public", { cache: "no-store" })
      .then((r) => r.json()).then((j) => { if (live) setData(j as Preview); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, []);

  const meta = SECTION_META[section];
  const samples = data?.sampleCards?.[SECTION_SAMPLES[section]] ?? [];
  const live: Listing[] = !data ? [] : section === "events" ? data.livePublicEvents : section === "requests" ? data.livePublicRequests : section === "friends" ? data.livePublicActivities
    : section === "home" ? [...data.livePublicEvents, ...data.livePublicActivities].slice(0, 6) : [];

  return (
    <div className="space-y-5" data-testid={`connections-preview-${section}`}>
      <nav aria-label="Connections previews" className="-mx-4 flex gap-1 overflow-x-auto px-4 sm:mx-0 sm:flex-wrap">
        <Link href="/connections" className={`inline-flex min-h-9 shrink-0 items-center rounded-full px-3 text-sm ${section === "home" ? "bg-[var(--trc-surface-2)] font-semibold ring-1 ring-[var(--trc-border-strong)]" : "text-[var(--trc-ink-soft)]"}`}>Overview</Link>
        {NAV.map((s) => (
          <Link key={s} href={`/connections/${s}`} className={`inline-flex min-h-9 shrink-0 items-center rounded-full px-3 text-sm ${section === s ? "bg-[var(--trc-surface-2)] font-semibold ring-1 ring-[var(--trc-border-strong)]" : "text-[var(--trc-ink-soft)]"}`}>{SECTION_META[s].title}</Link>
        ))}
      </nav>

      <section className="rounded-3xl border border-[#A78BFA]/35 bg-gradient-to-br from-[#1C123E] via-[#111536] to-[#070D1F] p-6 sm:p-8 space-y-4">
        <div className="flex flex-wrap gap-2">
          <Chip tone="info"><meta.Icon className="h-3.5 w-3.5" /> {meta.title}</Chip>
          <Chip><ShieldCheck className="h-3.5 w-3.5" /> Public preview · no sign-in needed</Chip>
          {meta.needs18 ? <Chip tone="warn"><Lock className="h-3.5 w-3.5" /> Participation is 18+</Chip> : null}
        </div>
        <h2 className="font-display text-2xl font-black text-white sm:text-3xl">{meta.intro}</h2>
        <ol className="grid gap-2 sm:grid-cols-3">
          {meta.how.map((h, i) => <li key={h} className="rounded-xl border border-white/10 bg-white/[0.04] p-3 text-xs text-[#D5E0F5]"><span className="font-black text-[#C4B5FD]">{i + 1}.</span> {h}</li>)}
        </ol>
        <p className="text-xs text-[#C9D6EE]"><strong className="text-white">Privacy:</strong> {meta.privacy}</p>
        {data && !data.enabled ? <Notice kind="info">Connections is not open for participation yet. Previews are still available.</Notice> : null}
      </section>

      {live.length > 0 ? (
        <section className="space-y-2">
          <h3 className="text-[11px] font-black uppercase tracking-[0.18em] text-[#C4B5FD]">Published by hosts for public discovery</h3>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {live.map((l) => (
              <article key={l.id} className="trc-card rounded-2xl p-4 space-y-1">
                <Chip>{l.categoryLabel}</Chip>
                <h4 className="font-bold">{l.title}</h4>
                <p className="text-xs text-[var(--trc-ink-muted)]">{l.eventPlace ? `${l.eventPlace}, ` : ""}{l.city} · {when(l)}</p>
                <p className="text-xs text-[var(--trc-ink-muted)]">{l.responseCount} {l.responseCount === 1 ? "response" : "responses"}{l.maxParticipants ? ` · ${l.maxParticipants} spots` : ""}</p>
              </article>
            ))}
          </div>
        </section>
      ) : (section === "events" || section === "requests" || section === "friends") && data ? (
        <Notice kind="info">No host has published a public {meta.title.toLowerCase()} listing right now. See the sample layout below.</Notice>
      ) : null}

      {samples.length > 0 ? (
        <section className="space-y-2">
          <h3 className="text-[11px] font-black uppercase tracking-[0.18em] text-[#C4B5FD]">Sample layouts (demonstration only)</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            {samples.map((s) => (
              <article key={s.id} className="trc-card rounded-2xl border-dashed p-4 space-y-2" aria-label={s.sampleLabel}>
                <Chip tone="warn">{s.sampleLabel}</Chip>
                <h4 className="font-bold">{s.title}</h4>
                <p className="text-xs text-[var(--trc-ink-muted)]">{s.subtitle} · {s.city}</p>
                <p className="text-sm">{s.summary}</p>
                <div className="flex flex-wrap gap-1.5">{s.badges.map((b) => <Chip key={b}>{b}</Chip>)}</div>
              </article>
            ))}
          </div>
        </section>
      ) : failed ? <Notice kind="info">Previews could not load. Check your connection and refresh.</Notice> : null}

      {section === "home" ? (
        <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {NAV.map((s) => { const m = SECTION_META[s]; return (
            <Link key={s} href={`/connections/${s}`} className="trc-card flex gap-3 rounded-2xl p-4 hover:bg-[var(--trc-surface-2)]">
              <m.Icon className="h-5 w-5 shrink-0 text-[#C4B5FD]" aria-hidden />
              <span><span className="block font-bold">{m.title}</span><span className="text-xs text-[var(--trc-ink-muted)]">{m.intro}</span></span>
            </Link>); })}
        </section>
      ) : null}

      <ParticipationCta section={section} eligibility={eligibility} nextPath={nextPath} onActivate={onActivate} />
    </div>
  );
}
