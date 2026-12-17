"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Compass, Handshake, Heart, MessageCircle, Moon, Radar, Users } from "lucide-react";
import { get, rows } from "./api";
import { useConnections } from "./ConnectionsProvider";
import { Chip, Notice, Section } from "./ui";

const CARDS = [
  { href: "/connections/love", title: "Love", body: "Meet people looking for a real relationship.", Icon: Heart },
  { href: "/connections/friends", title: "Friends", body: "Find friends and join activities.", Icon: Users },
  { href: "/connections/requests", title: "Requests", body: "Post what you are looking for, or respond to others.", Icon: Compass },
  { href: "/connections/nikah", title: "Nikah", body: "Marriage-minded introductions, with optional Wali involvement.", Icon: Moon },
  { href: "/connections/introductions", title: "Introductions", body: "Introduce two people. Both must agree.", Icon: Handshake },
  { href: "/connections/blueprint", title: "Blueprint", body: "Describe who you hope to meet and get alerts when someone fits.", Icon: Radar },
] as const;

export function ConnectionsHome() {
  const { me } = useConnections();
  const [matches, setMatches] = useState<number | null>(null);
  useEffect(() => { get<{ items?: unknown[]; data?: unknown[] }>("matches").then((r) => setMatches(rows(r).length)).catch(() => setMatches(null)); }, []);
  const p = (me.profile ?? {}) as Record<string, unknown>;
  const score = Number(p.completionScore ?? 0);

  return (
    <div className="space-y-4">
      {!me.verified ? <Notice kind="info">Verify your identity to earn a badge and unlock face-blur privacy. <Link className="underline" href="/connections/profile">Go to my profile</Link></Notice> : null}
      {score < 70 ? <Notice kind="info">Your profile is {score}% complete. A fuller profile gets better matches. <Link className="underline" href="/connections/profile">Finish it</Link></Notice> : null}
      <Section title={`Welcome, ${String(p.displayName ?? "")}`} action={<Link href="/connections/inbox" className="inline-flex items-center gap-1.5 text-sm underline"><MessageCircle className="h-4 w-4" aria-hidden /> Inbox{matches != null ? <Chip tone="info">{matches}</Chip> : null}</Link>}>
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {CARDS.map(({ href, title, body, Icon }) => (
            <li key={href}>
              <Link href={href} className="trc-card flex h-full gap-3 rounded-2xl p-4 transition hover:bg-[var(--trc-surface-2)]">
                <Icon className="mt-0.5 h-5 w-5 shrink-0 text-[var(--trc-blue)]" aria-hidden />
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
