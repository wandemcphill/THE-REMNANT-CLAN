"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CalendarDays, Compass, Handshake, Heart, MessageCircle, Moon, Radar, Users } from "lucide-react";
import { get, rows } from "./api";
import { useConnections } from "./ConnectionsProvider";
import { Chip, Notice, Section } from "./ui";

const CARDS = [
  { href: "/connections/love", title: "Love", body: "Meet people looking for a real relationship.", Icon: Heart },
  { href: "/connections/friends", title: "Friends", body: "Find friends and join activities.", Icon: Users },
  { href: "/connections/requests", title: "Requests", body: "Post what you are looking for, or respond to others.", Icon: Compass },
  { href: "/connections/events", title: "Events", body: "Find a hangout, party, rave, club night, or travel buddies. Your first listing is free.", Icon: CalendarDays },
  { href: "/connections/nikah", title: "Nikah", body: "Marriage-minded introductions, with optional Wali involvement.", Icon: Moon },
  { href: "/connections/introductions", title: "Introductions", body: "Introduce two people. Both must agree.", Icon: Handshake },
  { href: "/connections/blueprint", title: "Blueprint", body: "Describe who you hope to meet and get alerts when someone fits.", Icon: Radar },
] as const;

export function ConnectionsHome() {
  const { me } = useConnections();
  const [matches, setMatches] = useState<number | null>(null);
  useEffect(() => { get<{ items?: unknown[]; data?: unknown[] }>("matches").then((r) => setMatches(rows(r).length)).catch(() => setMatches(null)); }, []);
  const p = (me.profile ?? {}) as Record<string, unknown>;
  const score = Math.max(0, Math.min(100, Number(p.completionScore ?? 0)));
  const name = String(p.displayName ?? "").trim();

  return (
    <div className="space-y-4">
      {!me.verified ? <Notice kind="info">Verify your identity to earn a verified member badge. Face blur and silhouette privacy controls are already available in your profile. <Link className="font-semibold underline" href="/connections/profile">Go to my profile</Link></Notice> : null}
      {score < 100 ? (
        <section className="trc-card rounded-2xl p-4">
          <div className="mb-2 flex items-center justify-between gap-3 text-sm">
            <p className="font-semibold text-[var(--trc-ink)]">Profile {score}% complete</p>
            <Link className="font-semibold text-[var(--trc-blue)] underline" href="/connections/profile">Finish it</Link>
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-[var(--trc-surface-2)]" role="progressbar" aria-valuenow={score} aria-valuemin={0} aria-valuemax={100} aria-label="Profile completion">
            <div className="h-full rounded-full bg-[var(--trc-mint)]" style={{ width: `${score}%` }} />
          </div>
          <p className="mt-2 text-xs text-[var(--trc-ink-muted)]">A fuller profile is shown to more people and gets clearer compatibility scores.</p>
        </section>
      ) : null}
      <Section title={name ? `Welcome, ${name}` : "Welcome"} action={<Link href="/connections/inbox" className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-2 text-sm font-semibold underline"><MessageCircle className="h-4 w-4" aria-hidden /> Inbox{matches != null && matches > 0 ? <Chip tone="info">{matches}</Chip> : null}</Link>}>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CARDS.map(({ href, title, body, Icon }) => (
            <li key={href}>
              <Link href={href} className="flex h-full min-h-[5.5rem] gap-3 rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface-2)]/40 p-4 transition hover:border-[var(--trc-border-strong)] hover:bg-[var(--trc-surface-2)]">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-[var(--trc-surface)] text-[var(--trc-blue)]"><Icon className="h-5 w-5" aria-hidden /></span>
                <span><span className="block font-display font-bold">{title}</span><span className="text-sm text-[var(--trc-ink-muted)]">{body}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      </Section>
      <p className="text-xs text-[var(--trc-ink-muted)]">Connections is for adults only. Chats are text only: photos and videos cannot be sent. Compatibility scores are an aid, not a guarantee.</p>
    </div>
  );
}
