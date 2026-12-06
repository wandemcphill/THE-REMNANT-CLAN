"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/types/database";

type Status = {
  claim_day: string;
  timezone: string;
  available: boolean;
  claimed: boolean;
  amount: number;
};

export function DailyClaimClient({
  currentUser,
  initialStatus,
}: {
  currentUser: Profile;
  initialStatus: Status | null;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function claim() {
    startTransition(async () => {
      setError(null);
      const supabase = createClient();
      const { data, error: err } = await supabase.rpc("trc_claim_daily_promotional");
      if (err) {
        setError(err.message);
        return;
      }
      setStatus({
        claim_day: data.claim_day,
        timezone: "Africa/Lagos",
        available: false,
        claimed: true,
        amount: Number(data.amount || 5),
      });
      router.refresh();
    });
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-10">
      <p className="text-[11px] uppercase tracking-[0.2em] text-amber-300/80">
        Promotional TRC
      </p>
      <h1 className="mt-2 font-serif text-3xl text-zinc-50">Daily claim</h1>
      <p className="mt-2 text-sm text-zinc-400">
        Manual claim only — logging in does not auto-credit. One claim of{" "}
        <span className="text-amber-200">5 Promotional TRC</span> per Africa/Lagos
        calendar day. Missed days do not accumulate. Raffle entries only; cannot be
        gifted or withdrawn.
      </p>
      <p className="mt-4 text-xs text-zinc-500">Signed in as {currentUser.display_name}</p>

      <div className="mt-8 rounded-2xl border border-zinc-800 bg-zinc-950/60 p-5">
        {status ? (
          <>
            <p className="text-sm text-zinc-300">
              Lagos day: <span className="font-mono text-amber-200">{status.claim_day}</span>
            </p>
            <p className="mt-2 text-sm">
              {status.available
                ? "Today’s claim is available."
                : "Already claimed for today."}
            </p>
            <button
              type="button"
              disabled={pending || !status.available}
              onClick={claim}
              className="mt-4 rounded-xl border border-amber-400/40 bg-amber-500/20 px-4 py-2.5 text-sm font-bold text-amber-100 disabled:opacity-40"
            >
              Claim 5 Promotional TRC
            </button>
          </>
        ) : (
          <p className="text-sm text-rose-300">
            Claim status unavailable. Ensure Phase 7 migrations are applied.
          </p>
        )}
        {error ? <p className="mt-3 text-xs text-rose-300">{error}</p> : null}
      </div>

      <div className="mt-6 flex flex-wrap gap-4 text-sm">
        <Link href="/wallet/campaigns" className="text-amber-300 underline">
          Promotional campaigns
        </Link>
        <Link href="/wallet" className="text-amber-300 underline">
          Back to wallet
        </Link>
      </div>
    </div>
  );
}
