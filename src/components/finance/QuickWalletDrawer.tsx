"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, Coins, Gift, Sparkles, Ticket } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { DetailDrawer } from "@/components/ui/DetailDrawer";
import { StatusBanner } from "@/components/ui/StatePrimitives";
import { formatTrcCoin } from "@/lib/finance/money";
import {
  DAILY_CLAIM_CLASSIFICATION,
  DAILY_CLAIM_POOL_EMPTY_COPY,
  DAILY_BONUS_CLAIM_AMOUNT,
  assertDailyClaimGrant,
  isDailyClaimPoolExhausted,
} from "@/lib/finance/wallet-integrity";

export interface WalletDrawerSnapshot {
  ordinary: number;
  promotional: number;
  referral?: number;
  dailyBonus?: number;
  withdrawablePrize: number;
}

export function normalizeWalletDrawerSnapshot(data: unknown): WalletDrawerSnapshot {
  const payload = (data && typeof data === "object" ? data : {}) as {
    available?: unknown;
    classifications?: Record<string, unknown>;
  };
  const numberOrZero = (value: unknown) => {
    const parsed = Number(value ?? 0);
    return Number.isFinite(parsed) ? parsed : 0;
  };

  return {
    ordinary: numberOrZero(
      payload.classifications?.ordinary ?? payload.available
    ),
    promotional: numberOrZero(payload.classifications?.promotional),
    referral: numberOrZero(payload.classifications?.referral),
    dailyBonus: numberOrZero(payload.classifications?.daily_bonus),
    withdrawablePrize: numberOrZero(
      payload.classifications?.withdrawable_prize
    ),
  };
}

export function QuickWalletDrawer({
  open,
  onClose,
  snapshot,
  userId,
  isAuthenticated,
}: {
  open: boolean;
  onClose: () => void;
  snapshot: WalletDrawerSnapshot | null;
  userId: string | null;
  isAuthenticated: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [claimNote, setClaimNote] = useState<{
    tone: "success" | "warning" | "error";
    message: string;
  } | null>(null);
  const [dailyBonusDelta, setDailyBonusDelta] = useState(0);
  const [loadedWallet, setLoadedWallet] = useState<{
    userId: string;
    snapshot: WalletDrawerSnapshot;
  } | null>(null);
  const [walletLoading, setWalletLoading] = useState(false);
  const [walletLoadError, setWalletLoadError] = useState(false);

  // The AppShell snapshot is refreshed across the app; prefer it to the
  // drawer's fallback fetch so the displayed total never lags behind it.
  const activeSnapshot =
    snapshot ??
    (loadedWallet?.userId === userId ? loadedWallet.snapshot : null);

  useEffect(() => {
    const snapshotHasRestrictedBuckets =
      typeof snapshot?.referral === "number" &&
      typeof snapshot?.dailyBonus === "number";
    if (!open || !isAuthenticated || !userId || snapshotHasRestrictedBuckets) return;
    if (loadedWallet?.userId === userId) return;

    let active = true;
    setWalletLoading(true);
    setWalletLoadError(false);

    const supabase = createClient();
    void Promise.resolve(
      supabase.rpc("trc_coin_wallet_summary", { p_user_id: userId })
    ).then(({ data, error }) => {
        if (!active) return;
        if (error || !data) {
          setWalletLoadError(true);
          return;
        }
        setLoadedWallet({
          userId,
          snapshot: normalizeWalletDrawerSnapshot(data),
        });
      })
      .catch(() => {
        if (active) setWalletLoadError(true);
      })
      .finally(() => {
        if (active) setWalletLoading(false);
      });

    return () => {
      active = false;
    };
  }, [
    open,
    isAuthenticated,
    userId,
    snapshot?.referral,
    snapshot?.dailyBonus,
    loadedWallet?.userId,
  ]);

  useEffect(() => {
    setDailyBonusDelta(0);
  }, [activeSnapshot?.dailyBonus, userId]);

  const ordinary = activeSnapshot?.ordinary ?? 0;
  const promotional = activeSnapshot?.promotional ?? 0;
  const referral = activeSnapshot?.referral ?? 0;
  const dailyBonus = (activeSnapshot?.dailyBonus ?? 0) + dailyBonusDelta;
  const withdrawablePrize = activeSnapshot?.withdrawablePrize ?? 0;
  const totalDisplay =
    ordinary + promotional + referral + dailyBonus + withdrawablePrize;

  function handleDailyClaim() {
    if (!isAuthenticated) {
      onClose();
      router.push("/auth?mode=login&next=/wallet/claim");
      return;
    }
    startTransition(async () => {
      setClaimNote(null);
      try {
        const supabase = createClient();
        const { data, error } = await supabase.rpc("trc_claim_daily_bonus");
        if (error) {
          if (isDailyClaimPoolExhausted(error.message)) {
            setClaimNote({ tone: "warning", message: DAILY_CLAIM_POOL_EMPTY_COPY });
            return;
          }
          setClaimNote({ tone: "error", message: error.message });
          return;
        }
        const amount = Number(data?.amount ?? DAILY_BONUS_CLAIM_AMOUNT);
        const classification = String(
          data?.classification ?? DAILY_CLAIM_CLASSIFICATION
        );
        const grant = assertDailyClaimGrant({ amount, classification });
        if (!grant.ok) {
          setClaimNote({ tone: "error", message: grant.error });
          return;
        }
        setDailyBonusDelta((prev) => prev + amount);
        setClaimNote({
          tone: "success",
          message: `Claimed +${amount} Daily Bonus TRC for today (Africa/Lagos).`,
        });
        router.refresh();
      } catch (err) {
        setClaimNote({
          tone: "error",
          message:
            err instanceof Error
              ? err.message
              : "Could not complete daily claim. Please try again.",
        });
      }
    });
  }

  return (
    <DetailDrawer
      open={open}
      onClose={onClose}
      eyebrow="TRC Coin Ledger"
      title="Quick Wallet & Daily Claim"
      subtitle="Ordinary, promotional, Referral, Daily Bonus, and withdrawable-prize balances stay separate on the ledger."
      footer={
        <div className="grid grid-cols-2 gap-2">
          <Link
            href="/wallet"
            onClick={onClose}
            className="trc-btn-primary inline-flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs"
          >
            <span>Open Wallet</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <Link
            href="/marketplace/buy"
            onClick={onClose}
            className="trc-btn-quiet"
          >
            <Coins className="h-3.5 w-3.5" />
            <span>Buy &amp; Sell Coins</span>
          </Link>
        </div>
      }
    >
      {!isAuthenticated ? (
        <div className="rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface-2)] p-4 space-y-3">
          <p className="text-sm font-bold text-[var(--trc-ink)]">
            Sign in to view your TRC Coin balances
          </p>
          <p className="text-xs text-[var(--trc-ink-muted)]">
            Guests can browse live coin offers anytime. Sign in with your TRC username to claim 20 non-withdrawable Daily Bonus TRC each day.
          </p>
          <Link
            href="/auth?mode=login&next=/wallet"
            onClick={onClose}
            className="trc-btn-primary inline-flex w-full items-center justify-center rounded-xl px-4 py-2.5 text-xs"
          >
            Sign in to Wallet
          </Link>
        </div>
      ) : (
        <>
          <div className="rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface-2)]/70 p-4 space-y-3">
            <div>
              <p className="text-xs font-semibold text-[var(--trc-ink-muted)]">
                Combined Ledger Snapshot
              </p>
              <p className="mt-0.5 font-mono text-3xl font-black tabular-nums text-[var(--trc-ink)]">
                {activeSnapshot ? formatTrcCoin(totalDisplay) : walletLoading ? "Loading…" : "—"}
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <div className="rounded-xl border border-blue-500/25 bg-blue-500/10 p-2.5">
                <p className="text-[11px] font-extrabold text-[var(--trc-blue)]">
                  Ordinary
                </p>
                <p className="mt-0.5 font-mono text-sm font-black tabular-nums text-[var(--trc-ink)]">
                  {activeSnapshot ? formatTrcCoin(ordinary) : "—"}
                </p>
              </div>
              <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-2.5">
                <p className="text-[11px] font-extrabold text-[var(--trc-mint)]">
                  Promotional
                </p>
                <p className="mt-0.5 font-mono text-sm font-black tabular-nums text-[var(--trc-ink)]">
                  {activeSnapshot ? formatTrcCoin(promotional) : "—"}
                </p>
              </div>
              <div className="rounded-xl border border-violet-500/25 bg-violet-500/10 p-2.5">
                <p className="text-[11px] font-extrabold text-violet-300">
                  Referral
                </p>
                <p className="mt-0.5 font-mono text-sm font-black tabular-nums text-[var(--trc-ink)]">
                  {activeSnapshot ? formatTrcCoin(referral) : "—"}
                </p>
              </div>
              <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-2.5">
                <p className="text-[11px] font-extrabold text-amber-300">
                  Daily Bonus
                </p>
                <p className="mt-0.5 font-mono text-sm font-black tabular-nums text-[var(--trc-ink)]">
                  {activeSnapshot ? formatTrcCoin(dailyBonus) : "—"}
                </p>
              </div>
              <div className="rounded-xl border border-rose-500/25 bg-rose-500/10 p-2.5">
                <p className="text-[11px] font-extrabold text-[var(--trc-flame)]">
                  Prize
                </p>
                <p className="mt-0.5 font-mono text-sm font-black tabular-nums text-[var(--trc-ink)]">
                  {activeSnapshot ? formatTrcCoin(withdrawablePrize) : "—"}
                </p>
              </div>
            </div>

            <p className="text-xs text-[var(--trc-ink-muted)] leading-relaxed">
              Ordinary: standard uses · Promotional: eligible raffle entries · Referral: eligible games, hosting, shops and qualifying sponsored raffles only · Daily Bonus: eligible game wagers only · Withdrawable Prize: sell to verified traders or 1:1 convert to Ordinary. Referral and Daily Bonus cannot be used for Ajo.
            </p>
            {walletLoading && !activeSnapshot ? (
              <p className="text-xs text-[var(--trc-ink-muted)]">Loading your current balances…</p>
            ) : null}
            {walletLoadError && !activeSnapshot ? (
              <p className="text-xs text-amber-300">Wallet balances are temporarily unavailable. Open the full wallet to retry.</p>
            ) : null}
          </div>

          <div className="rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface)] p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-[var(--trc-mint)]">
                Africa/Lagos Daily Bonus
              </p>
              <p className="text-sm font-bold text-[var(--trc-ink)]">
                Manual Claim +20 Daily Bonus TRC
              </p>
            </div>
            <button
              type="button"
              disabled={pending}
              onClick={handleDailyClaim}
              className="inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[var(--trc-mint)] px-3.5 py-2 text-xs font-extrabold text-[var(--trc-mint-ink)] transition hover:brightness-110 disabled:opacity-50 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{pending ? "Claiming…" : "Claim +20"}</span>
            </button>
          </div>

          {claimNote ? (
            <StatusBanner tone={claimNote.tone} message={claimNote.message} />
          ) : null}

          <div className="grid grid-cols-2 gap-2 text-xs">
            <Link
              href="/marketplace/sell"
              onClick={onClose}
              className="trc-row flex items-center justify-between hover:border-[var(--trc-blue)] transition"
            >
              <span className="font-bold text-[var(--trc-ink)]">Sell Prize</span>
              <ArrowRight className="h-3.5 w-3.5 text-[var(--trc-blue)]" />
            </Link>
            <Link
              href="/raffle"
              onClick={onClose}
              className="trc-row flex items-center justify-between hover:border-[var(--trc-blue)] transition"
            >
              <span className="font-bold text-[var(--trc-ink)] flex items-center gap-1">
                <Ticket className="h-3.5 w-3.5 text-[var(--trc-flame)]" /> Raffle
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-[var(--trc-blue)]" />
            </Link>
            <Link
              href="/wallet/claim"
              onClick={onClose}
              className="trc-row flex items-center justify-between hover:border-[var(--trc-blue)] transition"
            >
              <span className="font-bold text-[var(--trc-ink)] flex items-center gap-1">
                <Gift className="h-3.5 w-3.5 text-[var(--trc-mint)]" /> Claim Page
              </span>
              <ArrowRight className="h-3.5 w-3.5 text-[var(--trc-blue)]" />
            </Link>
            <Link
              href="/marketplace/orders"
              onClick={onClose}
              className="trc-row flex items-center justify-between hover:border-[var(--trc-blue)] transition"
            >
              <span className="font-bold text-[var(--trc-ink)]">P2P Orders</span>
              <ArrowRight className="h-3.5 w-3.5 text-[var(--trc-blue)]" />
            </Link>
          </div>
        </>
      )}
    </DetailDrawer>
  );
}
