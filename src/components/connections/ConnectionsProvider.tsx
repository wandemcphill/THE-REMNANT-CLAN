"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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
    <div className="trc-card rounded-2xl p-6 text-center">
      <h2 className="font-display text-xl font-bold">Sign in to use Connections</h2>
      <p className="mt-1 text-sm text-[var(--trc-ink-muted)]">Connections uses your existing TRC account. There is no separate registration.</p>
      <Link href={`/auth?next=${encodeURIComponent(pathname || "/connections")}`} className={`${btnPrimary} mt-4`}>Sign in</Link>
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
