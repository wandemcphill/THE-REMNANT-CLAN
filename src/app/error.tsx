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
      <div className="trc-card-glow rounded-3xl p-8 text-center space-y-4">
        <span className="inline-block rounded-full border border-rose-400/35 bg-rose-400/10 px-3 py-0.5 text-[10px] font-black uppercase tracking-widest text-rose-200">
          Something went wrong
        </span>
        <h1 className="text-2xl font-black text-white">TRC could not open this page</h1>
        <p className="text-sm text-zinc-400">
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
