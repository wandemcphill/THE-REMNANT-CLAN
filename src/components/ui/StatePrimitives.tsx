"use client";

import React from "react";
import Link from "next/link";

export function LoadingSkeleton({
  rows = 3,
  className = "",
  dense = false,
}: {
  rows?: number;
  className?: string;
  dense?: boolean;
}) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className={`trc-card rounded-2xl ${
        dense ? "space-y-2.5 p-4" : "space-y-3 p-4 sm:p-5"
      } ${className}`}
    >
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className={`rounded-lg bg-[var(--trc-surface-2)] animate-pulse ${
            dense ? "h-3" : "h-4"
          }`}
          style={{ width: i === 0 ? "45%" : i === rows - 1 ? "70%" : "100%" }}
        />
      ))}
    </div>
  );
}

const EMPTY_ACTION_CLASS =
  "trc-gold-btn inline-flex items-center justify-center rounded-xl px-4 text-sm";

export function EmptyState({
  eyebrow,
  title,
  description,
  actionLabel,
  actionHref,
  onAction,
  variant = "panel",
  className = "",
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
  variant?: "panel" | "inline";
  className?: string;
}) {
  return (
    <div
      className={`${
        variant === "inline"
          ? "rounded-xl border border-transparent py-6 px-3 text-center sm:py-8"
          : "trc-empty rounded-2xl p-5 text-center sm:p-7"
      } ${className}`}
    >
      {eyebrow ? <p className="trc-eyebrow">{eyebrow}</p> : null}
      <h3 className="mt-1 font-display text-base font-semibold text-[var(--trc-ink)] sm:text-lg">
        {title}
      </h3>
      {description ? (
        <p className="mx-auto mt-1.5 max-w-md text-sm text-[var(--trc-ink-muted)] sm:mt-2">
          {description}
        </p>
      ) : null}
      {actionLabel && actionHref ? (
        <div className="mt-4 sm:mt-5">
          <Link href={actionHref} className={EMPTY_ACTION_CLASS}>
            {actionLabel}
          </Link>
        </div>
      ) : actionLabel && onAction ? (
        <div className="mt-4 sm:mt-5">
          <button type="button" onClick={onAction} className={EMPTY_ACTION_CLASS}>
            {actionLabel}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export type StatusTone = "error" | "success" | "warning" | "info";

const TONE_STYLES: Record<StatusTone, string> = {
  error:
    "border-rose-500/40 bg-rose-500/10 text-[var(--trc-ink)]",
  success:
    "border-emerald-500/40 bg-emerald-500/10 text-[var(--trc-ink)]",
  warning:
    "border-amber-500/40 bg-amber-500/10 text-[var(--trc-ink)]",
  info:
    "border-[var(--trc-border)] bg-[var(--trc-surface-2)]/75 text-[var(--trc-ink)]",
};

export function StatusBanner({
  tone = "info",
  title,
  message,
  action,
  className = "",
}: {
  tone?: StatusTone;
  title?: string;
  message: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-xl border px-4 py-3 text-sm ${
        action
          ? "flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
          : ""
      } ${TONE_STYLES[tone]} ${className}`}
    >
      <div className="min-w-0">
        {title ? <p className="font-semibold">{title}</p> : null}
        <p className={title ? "mt-0.5 text-xs sm:text-sm opacity-90" : ""}>
          {message}
        </p>
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
