import type { ReactNode } from "react";

const WIDTH = {
  desk: "max-w-5xl",
  wide: "max-w-7xl",
  read: "max-w-3xl",
  auth: "max-w-lg",
} as const;

export function PageFrame({
  children,
  width = "desk",
  className = "",
}: {
  children: ReactNode;
  width?: keyof typeof WIDTH;
  className?: string;
}) {
  return (
    <div className={`trc-page mx-auto w-full ${WIDTH[width]} px-4 py-8 ${className}`}>
      {children}
    </div>
  );
}

export function PageHeader({
  eyebrow,
  title,
  description,
  action,
}: {
  eyebrow?: string;
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div className="max-w-2xl">
        {eyebrow ? <p className="trc-eyebrow">{eyebrow}</p> : null}
        <h1 className="mt-1 font-display text-3xl font-bold text-zinc-50 sm:text-4xl">{title}</h1>
        {description ? (
          <p className="mt-2 text-sm leading-relaxed text-zinc-400">{description}</p>
        ) : null}
      </div>
      {action ? <div className="flex flex-wrap items-center gap-2">{action}</div> : null}
    </header>
  );
}

export function EmptyState({
  title,
  detail,
}: {
  title: string;
  detail?: string;
}) {
  return (
    <div className="trc-empty">
      <p className="text-sm font-semibold text-zinc-100">{title}</p>
      {detail ? <p className="mt-1 text-xs text-zinc-400">{detail}</p> : null}
    </div>
  );
}
