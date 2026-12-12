"use client";

import { PageFrame } from "@/components/layout/PageChrome";

export default function AppError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <PageFrame width="auth">
      <div className="trc-card-glow trc-fade-in rounded-3xl p-8 text-center space-y-4">
        <span className="trc-eyebrow">
          Something went wrong
        </span>
        <h1 className="font-display text-2xl font-bold text-[var(--trc-ink)]">TRC could not open this page</h1>
        <p className="text-sm text-[var(--trc-ink-muted)]">
          The clan HQ hit an unexpected error. Try the page again.
        </p>
        <button
          type="button"
          onClick={reset}
          className="trc-gold-btn inline-flex items-center rounded-xl px-5 py-2.5 text-xs cursor-pointer"
        >
          Try again
        </button>
      </div>
    </PageFrame>
  );
}
