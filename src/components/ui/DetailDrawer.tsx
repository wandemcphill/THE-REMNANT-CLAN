"use client";

import { useEffect } from "react";
import { X } from "lucide-react";

/**
 * Responsive Silicon-Valley-style slide-over drawer (right panel on desktop,
 * bottom/full sheet on mobile) for inspecting proofs, P2P offers, or KYC docs
 * without navigating away from the current workspace table.
 */
export function DetailDrawer({
  open,
  onClose,
  eyebrow,
  title,
  subtitle,
  children,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  eyebrow?: string;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
}) {
  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-stretch sm:justify-end bg-black/55 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="relative z-10 flex w-full max-h-[88dvh] sm:max-h-none sm:h-full sm:max-w-md flex-col justify-between rounded-t-3xl sm:rounded-none sm:rounded-l-3xl border-t sm:border-t-0 sm:border-l border-[var(--trc-border)] bg-[var(--trc-surface)] text-[var(--trc-ink)] shadow-2xl overflow-hidden trc-fade-in">
        <div className="flex items-start justify-between gap-3 border-b border-[var(--trc-border)] px-5 py-4">
          <div className="min-w-0">
            {eyebrow ? <p className="trc-eyebrow">{eyebrow}</p> : null}
            <h2 className="mt-0.5 font-display text-lg font-bold text-[var(--trc-ink)] truncate">
              {title}
            </h2>
            {subtitle ? (
              <p className="mt-0.5 text-xs text-[var(--trc-ink-muted)]">{subtitle}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close drawer"
            className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[var(--trc-border)] bg-[var(--trc-surface-2)] text-[var(--trc-ink)] hover:border-[var(--trc-blue)] cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-4">{children}</div>

        {footer ? (
          <div className="border-t border-[var(--trc-border)] bg-[var(--trc-surface-2)]/60 px-5 py-3.5">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}
