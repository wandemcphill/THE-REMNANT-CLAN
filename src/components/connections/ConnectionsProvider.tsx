"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowRight,
  CalendarDays,
  Compass,
  Handshake,
  Heart,
  HeartHandshake,
  Lock,
  Moon,
  Radar,
  ShieldCheck,
  Users,
} from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { ApiError, get, type ConfigResponse, type MeResponse } from "./api";
import { Onboarding } from "./Onboarding";
import { btnPrimary, Notice } from "./ui";

interface Ctx { me: MeResponse; config: ConfigResponse; refresh: () => Promise<void> }
const C = createContext<Ctx | null>(null);
export const useConnections = () => {
  const v = useContext(C);
  if (!v) throw new Error("useConnections must be used inside ConnectionsProvider");
  return v;
};

const TABS: Array<{ href: string; label: string }> = [
  { href: "/connections", label: "Home" },
  { href: "/connections/love", label: "Love" },
  { href: "/connections/friends", label: "Friends" },
  { href: "/connections/requests", label: "Requests" },
  { href: "/connections/events", label: "Events" },
  { href: "/connections/nikah", label: "Nikah" },
  { href: "/connections/introductions", label: "Introductions" },
  { href: "/connections/blueprint", label: "Blueprint" },
  { href: "/connections/inbox", label: "Inbox" },
  { href: "/connections/profile", label: "My profile" },
  { href: "/connections/account", label: "Account" },
];

type State = { kind: "loading" } | { kind: "signin" } | { kind: "off"; message: string } | { kind: "error"; message: string } | { kind: "ready"; me: MeResponse; config: ConfigResponse };

const LOAD_MS = 12_000;

export function ConnectionsProvider({ children, signedIn }: { children: ReactNode; signedIn: boolean }) {
  const pathname = usePathname();
  const [state, setState] = useState<State>(signedIn ? { kind: "loading" } : { kind: "signin" });

  const load = useCallback(async () => {
    try {
      const [me, config] = await new Promise<[MeResponse, ConfigResponse]>((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error("Connections is taking too long. Try again.")), LOAD_MS);
        Promise.all([get<MeResponse>("me"), get<ConfigResponse>("config")]).then(
          (value) => { clearTimeout(timer); resolve(value); },
          (error) => { clearTimeout(timer); reject(error); },
        );
      });
      setState({ kind: "ready", me, config });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setState({ kind: "signin" });
      else if (e instanceof ApiError && e.status === 503) setState({ kind: "off", message: e.message });
      else setState({ kind: "error", message: e instanceof Error ? e.message : "Could not load Connections" });
    }
  }, []);

  useEffect(() => { if (signedIn) void load(); }, [load, signedIn]);

  const value = useMemo<Ctx | null>(() => (state.kind === "ready" ? { me: state.me, config: state.config, refresh: load } : null), [state, load]);

  let body: ReactNode;
  if (state.kind === "loading") body = (
    <div role="status" aria-label="Loading Connections" className="space-y-3">
      <div className="h-28 animate-pulse rounded-2xl bg-[var(--trc-surface-2)]" />
      <div className="grid gap-3 sm:grid-cols-2"><div className="h-24 animate-pulse rounded-2xl bg-[var(--trc-surface-2)]" /><div className="h-24 animate-pulse rounded-2xl bg-[var(--trc-surface-2)]" /></div>
    </div>
  );
  else if (state.kind === "signin") body = (
    <div className="space-y-6">
      <section className="rounded-3xl border border-[#A78BFA]/35 bg-gradient-to-br from-[#1C123E] via-[#111536] to-[#070D1F] p-6 sm:p-8 space-y-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#A78BFA]/45 bg-[#8B5CF6]/20 px-3 py-1 text-[11px] font-black uppercase tracking-[0.16em] text-[#DDD6FE]">
            <HeartHandshake className="h-3.5 w-3.5" /> TRC Connections · Adults 18+
          </span>
          <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-[11px] font-bold text-[#D5E0F5]">
            <ShieldCheck className="h-3.5 w-3.5 text-[#2CEAA3]" /> Privacy You Control
          </span>
        </div>

        <div className="max-w-2xl space-y-2">
          <h2 className="font-display text-2xl sm:text-3xl font-black text-white">
            Meet People Intentionally for Love, Friendship, Nikah &amp; Events
          </h2>
          <p className="text-sm leading-relaxed text-[#D5E0F5]">
            Connections runs on your existing TRC account with zero separate registration.
            Explore what is inside below, then sign in or create a free TRC username to
            complete 18+ onboarding and view private member spaces.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href={`/auth?mode=login&next=${encodeURIComponent(pathname || "/connections")}`}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[#8B5CF6] px-5 py-2.5 text-xs font-extrabold text-white shadow-[0_12px_26px_-10px_rgba(139,92,246,0.8)] hover:brightness-110 transition"
          >
            <span>Sign in to Connections</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <Link
            href={`/auth?mode=register&next=${encodeURIComponent(pathname || "/connections")}`}
            className="trc-btn-quiet text-xs"
          >
            Create Free TRC Account
          </Link>
        </div>

        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3 pt-2 border-t border-white/10 text-xs text-[#C9D6EE]">
          <div className="flex items-start gap-2">
            <Lock className="h-4 w-4 shrink-0 text-[#C4B5FD] mt-0.5" />
            <span>
              <strong className="text-white">Text-only chats:</strong> Photos and videos
              cannot be sent in DMs; TRC stickers are supported.
            </span>
          </div>
          <div className="flex items-start gap-2">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#2CEAA3] mt-0.5" />
            <span>
              <strong className="text-white">Server-side face blur:</strong> Identity
              verification unlocks blur-privacy controls and verified badges.
            </span>
          </div>
          <div className="flex items-start gap-2">
            <Moon className="h-4 w-4 shrink-0 text-[#F5C542] mt-0.5" />
            <span>
              <strong className="text-white">Optional Wali access:</strong> Walis act on
              behalf of a member with a standard TRC sign-in.
            </span>
          </div>
        </div>
      </section>

      <section className="space-y-3">
        <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#C4B5FD]">
          7 Spaces Inside Connections
        </p>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            { title: "Love", body: "Meet adults looking for a genuine, intentional relationship.", Icon: Heart },
            { title: "Friends", body: "Find friends, shared interests, and local community activities.", Icon: Users },
            { title: "Nikah", body: "Marriage-minded introductions with optional Wali participation.", Icon: Moon },
            { title: "Events", body: "Discover hangouts, parties, nights out, and travel buddies.", Icon: CalendarDays },
            { title: "Requests", body: "Post who you are looking to meet or respond to open requests.", Icon: Compass },
            { title: "Introductions", body: "Introduce two people you know — both must consent to connect.", Icon: Handshake },
            { title: "Blueprint", body: "Describe who you hope to meet and receive alerts on strong fits.", Icon: Radar },
          ].map(({ title, body, Icon }) => (
            <div
              key={title}
              className="rounded-2xl border border-white/10 bg-[var(--trc-surface)] p-4 flex gap-3"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-[#A78BFA]/30 bg-[#8B5CF6]/15 text-[#C4B5FD]">
                <Icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <h3 className="font-display text-sm font-black text-white">{title}</h3>
                <p className="mt-0.5 text-xs leading-relaxed text-[var(--trc-ink-muted)]">
                  {body}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
  else if (state.kind === "off") body = <Notice kind="info">TRC Connections is not open yet. {state.message}</Notice>;
  else if (state.kind === "error") body = (
    <div className="space-y-3">
      <Notice kind="error">{state.message}</Notice>
      <button type="button" className={btnPrimary} onClick={() => { setState({ kind: "loading" }); void load(); }}>Try again</button>
    </div>
  );
  // A Wali only needs a TRC account: they act on behalf of a member and never create a dating profile.
  else if (!state.me.activated && /^\/connections\/(nikah\/)?wali(\/|$)/.test(pathname || "")) body = <C.Provider value={value}>{children}</C.Provider>;
  else if (!state.me.activated) body = <C.Provider value={value}><Onboarding /></C.Provider>;
  else body = <C.Provider value={value}>{children}</C.Provider>;

  return (
    <div className="space-y-4">
      {state.kind === "ready" && state.me.activated ? (
        <nav aria-label="Connections sections" className="sticky top-0 z-20 -mx-4 flex gap-1 overflow-x-auto border-b border-[var(--trc-border)] bg-[var(--trc-bg)]/95 px-4 py-2 backdrop-blur sm:mx-0 sm:rounded-2xl sm:border sm:px-2">
          {TABS.map((t) => {
            const active = t.href === "/connections" ? pathname === t.href : pathname?.startsWith(t.href);
            return (
              <Link key={t.href} href={t.href} aria-current={active ? "page" : undefined}
                className={`inline-flex min-h-10 shrink-0 items-center rounded-full px-3.5 text-sm ${active ? "bg-[var(--trc-surface-2)] font-semibold text-[var(--trc-ink)] ring-1 ring-[var(--trc-border-strong)]" : "text-[var(--trc-ink-soft)] hover:bg-[var(--trc-surface-2)]"}`}>
                {t.label}
              </Link>
            );
          })}
        </nav>
      ) : null}
      {body}
    </div>
  );
}
