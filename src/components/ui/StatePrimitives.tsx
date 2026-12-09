"use client";

import React from "react";
import Link from "next/link";

export function LoadingSkeleton({
  rows = 3,
  className = "",
}: {
  rows?: number;
  className?: string;
}) {
  return (
    <div
      role="status"
      aria-label="Loading"
      className={`trc-card rounded-2xl p-5 space-y-3 ${className}`}
    >
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="h-4 rounded-lg bg-zinc-800/70 animate-pulse"
          style={{ width: i === 0 ? "45%" : i === rows - 1 ? "70%" : "100%" }}
        />
      ))}
    </div>
  );
}

export function EmptyState({
  eyebrow,
  title,
  description,
  actionLabel,
  actionHref,
  onAction,
  className = "",
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  actionLabel?: string;
  actionHref?: string;
  onAction?: () => void;
  className?: string;
}) {
  return (
    <div className={`trc-empty rounded-2xl p-6 sm:p-8 text-center ${className}`}>
      {eyebrow ? <p className="trc-eyebrow">{eyebrow}</p> : null}
      <h3 className="mt-1 font-display text-lg font-semibold text-zinc-100">
        {title}
      </h3>
      {description ? (
        <p className="mx-auto mt-2 max-w-md text-sm text-zinc-400">
          {description}
        </p>
      ) : null}
      {actionLabel && actionHref ? (
        <div className="mt-5">
          <Link
            href={actionHref}
            className="inline-flex items-center justify-center rounded-xl bg-[#e6b953] px-4 py-2 text-sm font-semibold text-[#070709] transition hover:bg-[#f7d27a]"
          >
            {actionLabel}
          </Link>
        </div>
      ) : actionLabel && onAction ? (
        <div className="mt-5">
          <button
            type="button"
            onClick={onAction}
            className="inline-flex items-center justify-center rounded-xl bg-[#e6b953] px-4 py-2 text-sm font-semibold text-[#070709] transition hover:bg-[#f7d27a]"
          >
            {actionLabel}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export type StatusTone = "error" | "success" | "warning" | "info";

const TONE_STYLES: Record<StatusTone, string> = {
  error: "border-rose-500/40 bg-rose-950/40 text-rose-200",
  success: "border-emerald-500/40 bg-emerald-950/35 text-emerald-200",
  warning: "border-amber-400/40 bg-amber-950/35 text-amber-200",
  info: "border-[#e6b953]/30 bg-[#171721]/80 text-zinc-200",
};

export function StatusBanner({
  tone = "info",
  title,
  message,
  className = "",
}: {
  tone?: StatusTone;
  title?: string;
  message: string;
  className?: string;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-xl border px-4 py-3 text-sm ${TONE_STYLES[tone]} ${className}`}
    >
      {title ? <p className="font-semibold">{title}</p> : null}
      <p className={title ? "mt-0.5 opacity-95" : ""}>{message}</p>
    </div>
  );
}
