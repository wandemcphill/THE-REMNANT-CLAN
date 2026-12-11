"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PageHeader } from "@/components/layout/PageChrome";
import {
  DAILY_CLAIM_CLASSIFICATION,
  DAILY_PROMOTIONAL_CLAIM_AMOUNT,
  assertDailyClaimGrant,
} from "@/lib/finance/wallet-integrity";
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
      const amount = Number(data?.amount ?? DAILY_PROMOTIONAL_CLAIM_AMOUNT);
      const classification = String(data?.classification ?? DAILY_CLAIM_CLASSIFICATION);
      const grant = assertDailyClaimGrant({ amount, classification });
      if (!grant.ok) {
        setError(grant.error);
        return;
      }
      setStatus({
        claim_day: data.claim_day,
        timezone: "Africa/Lagos",
        available: false,
        claimed: true,
        amount,
      });
      router.refresh();
    });
  }

  return (
    <div>
      <PageHeader
        eyebrow="Promotional TRC"
        title="Daily claim"
        description="Manual claim only — logging in does not auto-credit. One claim of 5 Promotional TRC per Africa/Lagos calendar day. Missed days do not accumulate. Raffle entries only; cannot be gifted or withdrawn."
      />
      <p className="mt-4 text-xs text-zinc-500">Signed in as {currentUser.display_name}</p>

      <div className="trc-card trc-fade-in mt-6 rounded-3xl p-5 sm:p-6 space-y-4">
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
              className="trc-gold-btn mt-4 rounded-xl px-4 text-sm disabled:opacity-40"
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

      <div className="mt-6 flex flex-wrap gap-3">
        <Link href="/wallet/campaigns" className="trc-btn-quiet">
          Promotional campaigns
        </Link>
        <Link href="/wallet" className="trc-btn-quiet">
          Back to wallet
        </Link>
      </div>
    </div>
  );
}
