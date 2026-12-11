import type { ReactNode } from "react";
import { EmptyState as StateEmptyState } from "@/components/ui/StatePrimitives";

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
    <div
      className={`trc-page mx-auto w-full ${WIDTH[width]} px-4 py-5 sm:py-8 ${className}`}
    >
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
    <header className="mb-4 flex flex-wrap items-end justify-between gap-3 sm:mb-6 sm:gap-4">
      <div className="max-w-2xl min-w-0">
        {eyebrow ? <p className="trc-eyebrow">{eyebrow}</p> : null}
        <h1 className="trc-editorial-title mt-1 font-display text-2xl font-bold text-[var(--trc-ink)] sm:text-4xl">
          {title}
        </h1>
        {description ? (
          <p className="mt-1.5 text-sm leading-relaxed text-[var(--trc-ink-muted)] sm:mt-2">
            {description}
          </p>
        ) : null}
      </div>
      {action ? (
        <div className="flex flex-wrap items-center gap-2">{action}</div>
      ) : null}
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
  return <StateEmptyState title={title} description={detail} />;
}
