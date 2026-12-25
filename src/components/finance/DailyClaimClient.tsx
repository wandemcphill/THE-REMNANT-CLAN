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
  DAILY_BONUS_CLAIM_AMOUNT,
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
          eyebrow="Daily Bonus TRC"
          title="Daily claim"
          description="Claim 20 restricted TRC each Lagos day for eligible game wagers. It cannot be withdrawn or used in Ajo or raffles."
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
      try {
        const supabase = createClient();
        const { data, error: err } = await supabase.rpc("trc_claim_daily_bonus");
        if (err) {
          if (isDailyClaimPoolExhausted(err.message)) {
            setPoolEmpty(true);
            setError(null);
            return;
          }
          setError(err.message);
          return;
        }
        const amount = Number(data?.amount ?? DAILY_BONUS_CLAIM_AMOUNT);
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
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "Could not complete daily claim."
        );
      }
    });
  }

  return (
    <div>
      <PageHeader
        eyebrow="Daily Bonus TRC"
        title="Daily claim"
        description={`Signed in as ${currentUser.display_name}. Manual claim only — logging in does not auto-credit. One claim of 20 Daily Bonus TRC per Africa/Lagos calendar day. Missed days do not accumulate. Eligible game wagers only — no withdrawal, no raffles (including sponsored raffles), and no Ajo.`}
      />

      <div className="trc-sheet trc-texture-vault trc-fade-in mt-4 space-y-4 rounded-2xl p-5 sm:mt-5 sm:p-6">
        {status ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--trc-border)] pb-3">
              <div>
                <p className="trc-eyebrow">Lagos day</p>
                <p className="mt-1 font-mono text-base font-bold tabular-nums text-[var(--trc-blue)]">
                  {status.claim_day}
                </p>
              </div>
              <span
                className={`rounded-full border px-3 py-1 text-xs font-extrabold ${
                  status.available
                    ? "border-[var(--trc-mint)]/40 bg-[var(--trc-mint-soft)] text-[var(--trc-mint)]"
                    : "border-[var(--trc-border)] bg-[var(--trc-surface-2)] text-[var(--trc-ink-muted)]"
                }`}
              >
                {status.available ? "Ready to claim" : "Already claimed"}
              </span>
            </div>
            <p className="text-sm text-[var(--trc-ink-soft)]">
              {status.available
                ? "Today’s 20 Daily Bonus TRC claim is available."
                : "Already claimed for today."}
            </p>
            {!status.available ? (
              <StatusBanner
                tone="info"
                message="You already claimed 20 Daily Bonus TRC for this Lagos day. Come back tomorrow."
              />
            ) : null}
            {poolEmpty ? (
              <EmptyState
                variant="inline"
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
                className="trc-btn-primary rounded-xl px-5 text-sm disabled:opacity-40"
              >
                {pending ? "Claiming…" : "Claim 20 Daily Bonus TRC"}
              </button>
            )}
          </>
        ) : (
          <EmptyState
            variant="inline"
            eyebrow="Claim status"
            title="Claim status unavailable"
            description="Your daily claim status could not be loaded right now. Please refresh or try again shortly."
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
          Reward campaigns
        </Link>
        <Link href="/wallet" className="trc-btn-quiet">
          Back to wallet
        </Link>
      </div>
    </div>
  );
}
