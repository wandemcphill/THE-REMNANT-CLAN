import type { ReactNode } from 'react';

/**
 * Full-bleed stage screens for the JAPA host shell (loading, device gate, error).
 * Presentational only: no hooks, safe to render from server and client components.
 * Palette follows the TRC Stage world (Broadcast Matte Carbon ground, Vermilion accent).
 */

const STAGE_GROUND = 'bg-[#121417]';

function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <p
      aria-hidden="true"
      className={
        compact
          ? 'font-display text-3xl font-black tracking-[-0.03em] text-[#f1f2f4]'
          : 'font-display text-[clamp(3.5rem,11vw,6rem)] font-black leading-[0.9] tracking-[-0.03em] text-[#f1f2f4]'
      }
    >
      JAPA
    </p>
  );
}

function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="rounded-md border border-white/20 bg-white/5 px-1.5 py-0.5 font-sans text-[0.7rem] font-semibold text-[#d5d8de]">
      {children}
    </kbd>
  );
}

export function JapaLoadingScreen({ label = 'Opening the world' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className={`relative flex h-full min-h-[22rem] w-full flex-col justify-end overflow-hidden ${STAGE_GROUND} px-6 pb-10 pt-16 sm:px-12 sm:pb-14`}
    >
      <div className="max-w-xl space-y-4">
        <Wordmark />
        <p className="text-base font-semibold text-[#f1f2f4] sm:text-lg">{label}…</p>
        <p className="text-sm text-[#a9adb5]">Lagos, London and Atlanta are loading.</p>
      </div>

      <p className="absolute bottom-10 right-6 hidden items-center gap-3 text-xs text-[#a9adb5] sm:right-12 sm:bottom-14 sm:flex">
        <span className="flex items-center gap-1.5">
          <Key>W</Key>
          <Key>A</Key>
          <Key>S</Key>
          <Key>D</Key>
          move
        </span>
        <span className="flex items-center gap-1.5">
          <Key>E</Key>
          interact
        </span>
        <span className="flex items-center gap-1.5">
          <Key>Esc</Key>
          menu
        </span>
      </p>

      <div className="japa-loadbar absolute inset-x-0 bottom-0 h-0.5 overflow-hidden bg-white/10" aria-hidden="true" />
    </div>
  );
}

export function JapaMessageScreen({
  title,
  children,
  actions,
  role = 'alert',
}: {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  role?: 'alert' | 'status';
}) {
  return (
    <div
      className={`flex h-full min-h-[22rem] w-full flex-col justify-end ${STAGE_GROUND} px-6 pb-10 pt-16 sm:px-12 sm:pb-14`}
    >
      <div className="max-w-xl space-y-5" role={role}>
        <Wordmark compact />
        <h1 className="font-display text-2xl font-bold leading-tight text-[#f1f2f4] [text-wrap:balance] sm:text-3xl">
          {title}
        </h1>
        <div className="space-y-2 text-sm leading-relaxed text-[#a9adb5] sm:text-base">{children}</div>
        {actions ? <div className="flex flex-wrap items-center gap-3 pt-1">{actions}</div> : null}
      </div>
    </div>
  );
}

const ACTION_BASE =
  'inline-flex min-h-11 cursor-pointer items-center justify-center rounded-xl px-5 text-sm font-bold transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2ceaa3]';

export const JAPA_ACTION_PRIMARY = `${ACTION_BASE} bg-[#ff4d2e] text-[#121417] hover:bg-[#ff6a4f] active:bg-[#e8401f]`;
export const JAPA_ACTION_SECONDARY = `${ACTION_BASE} border border-white/25 text-[#f1f2f4] hover:bg-white/10 active:bg-white/15`;
