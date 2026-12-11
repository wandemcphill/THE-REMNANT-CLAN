"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { PageHeader } from "@/components/layout/PageChrome";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import {
  DAILY_CLAIM_CLASSIFICATION,
  DAILY_CLAIM_POOL_EMPTY_COPY,
  DAILY_PROMOTIONAL_CLAIM_AMOUNT,
  assertDailyClaimGrant,
  isDailyClaimPoolExhausted,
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
  currentUser: Profile | null;
  initialStatus: Status | null;
}) {
  const router = useRouter();
  const [status, setStatus] = useState(initialStatus);
  const [error, setError] = useState<string | null>(null);
  const [poolEmpty, setPoolEmpty] = useState(false);
  const [pending, startTransition] = useTransition();

  if (!currentUser) {
    return (
      <div>
        <PageHeader
          eyebrow="Promotional TRC"
          title="Daily claim"
          description="Manual claim only — logging in does not auto-credit."
        />
        <EmptyState
          eyebrow="Wallet"
          title="Profile unavailable"
          description="Sign in again to load your claim status. No promotional balance is shown until a profile is available."
          actionLabel="Sign in"
          actionHref="/auth?mode=login&next=/wallet/claim"
        />
      </div>
    );
  }

  function claim() {
    startTransition(async () => {
      setError(null);
      setPoolEmpty(false);
      const supabase = createClient();
      const { data, error: err } = await supabase.rpc("trc_claim_daily_promotional");
      if (err) {
        if (isDailyClaimPoolExhausted(err.message)) {
          setPoolEmpty(true);
          setError(null);
          return;
        }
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
        description={`Signed in as ${currentUser.display_name}. Manual claim only — logging in does not auto-credit. One claim of 5 Promotional TRC per Africa/Lagos calendar day. Missed days do not accumulate. Raffle entries only; cannot be gifted or withdrawn.`}
      />

      <div className="trc-card trc-fade-in mt-4 space-y-3 rounded-3xl p-4 sm:mt-5 sm:space-y-4 sm:p-5">
        {status ? (
          <>
            <div>
              <p className="trc-eyebrow">Lagos day</p>
              <p className="mt-1 font-mono text-sm tabular-nums text-amber-200">
                {status.claim_day}
              </p>
            </div>
            <p className="text-sm text-zinc-300">
              {status.available
                ? "Today’s claim is available."
                : "Already claimed for today."}
            </p>
            {!status.available ? (
              <StatusBanner
                tone="info"
                message="You already claimed 5 Promotional TRC for this Lagos day. Come back tomorrow."
              />
            ) : null}
            {poolEmpty ? (
              <EmptyState
                eyebrow="Promotional pool"
                title="Pool empty for now"
                description={DAILY_CLAIM_POOL_EMPTY_COPY}
                actionLabel="Back to wallet"
                actionHref="/wallet"
              />
            ) : (
              <button
                type="button"
                disabled={pending || !status.available}
                onClick={claim}
                className="trc-gold-btn rounded-xl px-4 text-sm disabled:opacity-40"
              >
                {pending ? "Claiming…" : "Claim 5 Promotional TRC"}
              </button>
            )}
          </>
        ) : (
          <EmptyState
            eyebrow="Claim status"
            title="Claim status unavailable"
            description="Ensure Phase 7 migrations are applied. No promotional credit is offered until status loads."
            actionLabel="Back to wallet"
            actionHref="/wallet"
          />
        )}
        {error ? (
          <StatusBanner tone="error" title="Claim failed" message={error} />
        ) : null}
      </div>

      <div className="mt-4 flex flex-wrap gap-2 sm:mt-5 sm:gap-3">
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
