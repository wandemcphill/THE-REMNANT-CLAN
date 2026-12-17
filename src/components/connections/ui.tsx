"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { Lock, ShieldCheck, User } from "lucide-react";
import type { MediaView, ProfileCard } from "./api";

export const btnPrimary = "trc-btn-primary inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-4 text-sm font-semibold disabled:opacity-50";
export const btnQuiet = "trc-btn-quiet inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-sm disabled:opacity-50";
export const btnDanger = "trc-btn-quiet inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-sm text-[var(--trc-flame)] disabled:opacity-50";

export function Chip({ children, tone = "plain", onClick, active }: { children: ReactNode; tone?: "plain" | "ok" | "warn" | "info"; onClick?: () => void; active?: boolean }) {
  const toneCls = tone === "ok" ? "border-[var(--trc-mint)] text-[var(--trc-mint)]" : tone === "warn" ? "border-[var(--trc-flame)] text-[var(--trc-flame)]" : tone === "info" ? "border-[var(--trc-blue)] text-[var(--trc-blue)]" : "border-[var(--trc-border)] text-[var(--trc-ink-soft)]";
  const cls = `inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs ${toneCls} ${active ? "bg-[var(--trc-surface-2)] font-semibold" : ""}`;
  return onClick ? <button type="button" onClick={onClick} className={`${cls} min-h-8 hover:bg-[var(--trc-surface-2)]`}>{children}</button> : <span className={cls}>{children}</span>;
}

export function Section({ title, hint, action, children }: { title: string; hint?: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="trc-card rounded-2xl p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div><h2 className="font-display text-lg font-bold text-[var(--trc-ink)]">{title}</h2>{hint ? <p className="mt-0.5 text-sm text-[var(--trc-ink-muted)]">{hint}</p> : null}</div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Notice({ kind = "info", children }: { kind?: "error" | "success" | "info" | "warning"; children: ReactNode }) {
  const cls = kind === "error" ? "border-[var(--trc-flame)]" : kind === "success" ? "border-[var(--trc-mint)]" : kind === "warning" ? "border-amber-500" : "border-[var(--trc-border-strong)]";
  return <div role={kind === "error" ? "alert" : "status"} className={`rounded-xl border ${cls} bg-[var(--trc-surface-2)] px-3 py-2 text-sm text-[var(--trc-ink)]`}>{children}</div>;
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block text-sm">
      <span className="mb-1 block font-medium text-[var(--trc-ink)]">{label}</span>
      {children}
      {hint ? <span className="mt-1 block text-xs text-[var(--trc-ink-muted)]">{hint}</span> : null}
    </label>
  );
}

export function Select({ value, onChange, options, placeholder }: { value: string; onChange: (v: string) => void; options: Array<string | { value: string; label: string }>; placeholder?: string }) {
  return (
    <select className="trc-field min-h-10 w-full rounded-xl px-3" value={value} onChange={(e) => onChange(e.target.value)}>
      {placeholder !== undefined ? <option value="">{placeholder}</option> : null}
      {options.map((o) => { const v = typeof o === "string" ? o : o.value; const l = typeof o === "string" ? o : o.label; return <option key={v} value={v}>{l}</option>; })}
    </select>
  );
}

/** Toggle a value in a list. */
export const toggle = (list: string[], v: string) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

export function MultiPick({ options, value, onChange }: { options: Array<{ value: string; label: string }>; value: string[]; onChange: (v: string[]) => void }) {
  return <div className="flex flex-wrap gap-1.5">{options.map((o) => <Chip key={o.value} active={value.includes(o.value)} onClick={() => onChange(toggle(value, o.value))} tone={value.includes(o.value) ? "info" : "plain"}>{o.label}</Chip>)}</div>;
}

/** Renders only what the server chose to deliver: a derivative (blurred / silhouette) or a locked placeholder. No CSS "blur" of originals. */
export function MediaTile({ media, name, className = "" }: { media: MediaView | null | undefined; name: string; className?: string }) {
  const [failed, setFailed] = useState(false);
  const src = media?.url ?? media?.posterUrl ?? null;
  return (
    <div className={`relative grid place-items-center overflow-hidden bg-[var(--trc-surface-2)] ${className}`}>
      {src && !failed ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt={media?.variant === "display" ? name : `${name} (photo hidden by member)`} className="h-full w-full object-cover" loading="lazy" onError={() => setFailed(true)} />
      ) : (
        <User className="h-10 w-10 text-[var(--trc-ink-muted)]" aria-hidden />
      )}
      {media?.locked ? <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2 py-1 text-[11px] text-white"><Lock className="h-3 w-3" /> Private</span> : null}
      {media && media.variant !== "display" && !media.locked && media.kind === "photo" ? <span className="absolute bottom-2 left-2 rounded-full bg-black/60 px-2 py-1 text-[11px] text-white">{media.variant === "blurred" ? "Face hidden" : "Photo hidden"}</span> : null}
    </div>
  );
}

export function VerifiedBadge() {
  return <span className="inline-flex items-center gap-1 text-xs text-[var(--trc-mint)]" title="Identity verified"><ShieldCheck className="h-3.5 w-3.5" aria-hidden /> Verified</span>;
}

export function cover(card: Pick<ProfileCard, "media">): MediaView | null {
  return card.media.find((m) => m.kind === "photo" && m.isPrimary) ?? card.media.find((m) => m.kind === "photo") ?? null;
}

export function Modal({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") closeRef.current(); };
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    panel.current?.focus();
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, []);
  return (
    <div className="fixed inset-0 z-50 grid place-items-end bg-black/60 p-0 sm:place-items-center sm:p-4" role="presentation" onClick={onClose}>
      <div ref={panel} tabIndex={-1} className={`trc-card max-h-[92vh] w-full overflow-y-auto rounded-t-2xl p-4 outline-none sm:rounded-2xl sm:p-6 ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"}`} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="font-display text-xl font-bold text-[var(--trc-ink)]">{title}</h2>
          <button type="button" onClick={onClose} className={btnQuiet} aria-label="Close">Close</button>
        </div>
        {children}
      </div>
    </div>
  );
}
