"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowRight, CheckCircle2, CreditCard, Loader2, ShieldCheck } from "lucide-react";

type Provider = "paystack" | "korapay";

export function DirectCoinCheckout({
  signedIn,
  rate,
  paystackEnabled,
  korapayEnabled,
}: {
  signedIn: boolean;
  rate: number;
  paystackEnabled: boolean;
  korapayEnabled: boolean;
}) {
  const [coinQty, setCoinQty] = useState("100");
  const [provider, setProvider] = useState<Provider>(
    paystackEnabled ? "paystack" : "korapay"
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const attemptKeyRef = useRef<string | null>(null);

  const amount = useMemo(() => {
    const qty = Number(coinQty);
    if (!Number.isFinite(qty) || qty <= 0) return null;
    return Math.round(qty * rate * 100) / 100;
  }, [coinQty, rate]);

  const korapayAmountValid =
    amount != null && Math.abs(amount - Math.round(amount)) < 0.000001;
  const paystackAmountValid = amount != null && amount >= 50;
  const providerEnabled =
    provider === "paystack" ? paystackEnabled : korapayEnabled;
  const anyProviderEnabled = paystackEnabled || korapayEnabled;

  async function checkout() {
    if (busy) return;
    const qty = Number(coinQty);
    if (!Number.isFinite(qty) || qty <= 0) {
      setError("Enter a valid TRC Coin quantity.");
      return;
    }
    if (!providerEnabled) {
      setError(`${provider === "paystack" ? "Paystack" : "Korapay"} direct checkout is currently disabled.`);
      return;
    }
    if (provider === "paystack" && !paystackAmountValid) {
      setError("Paystack requires a minimum checkout of ₦50. Increase the TRC quantity.");
      return;
    }
    if (provider === "korapay" && !korapayAmountValid) {
      setError("Korapay requires a whole-naira total. Adjust your TRC quantity.");
      return;
    }

    setBusy(true);
    setError(null);
    attemptKeyRef.current ??= (
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `trc-${Date.now()}-${Math.random().toString(36).slice(2)}`
    );

    try {
      const response = await fetch("/api/finance/direct-purchase/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          coinQty: coinQty,
          provider,
          idempotencyKey: attemptKeyRef.current,
        }),
      });
      const json = await response.json().catch(() => ({})) as {
        error?: string;
        checkoutUrl?: string | null;
        terminal?: boolean;
        needsReconciliation?: boolean;
        reference?: string;
        status?: string;
      };

      if (!response.ok) {
        if (response.status >= 400 && response.status < 500) {
          attemptKeyRef.current = null;
        }
        throw new Error(json.error || "Could not initialise checkout.");
      }
      if (json.needsReconciliation) {
        setError(json.error || "This payment attempt is being reconciled. Do not start another checkout yet.");
        return;
      }
      if (json.checkoutUrl) {
        window.location.assign(json.checkoutUrl);
        return;
      }
      attemptKeyRef.current = null;
      throw new Error(
        json.terminal
          ? "This checkout is under review or has ended. Please check your wallet or contact TRC support before creating another order."
          : "The payment page was not returned. Your order has not been confirmed."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start direct checkout.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section id="direct-purchase" className="trc-sheet mb-5 overflow-hidden rounded-2xl border border-emerald-400/30">
      <div className="grid gap-4 p-4 sm:p-5 lg:grid-cols-[1.1fr_1fr] lg:items-center">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-3 py-1 text-[10px] font-black uppercase tracking-wider text-emerald-200">
            <ShieldCheck className="h-3.5 w-3.5" />
            Direct platform checkout
          </div>
          <h2 className="mt-2 font-display text-xl font-black text-[var(--trc-ink)]">
            Buy TRC Coin instantly
          </h2>
          <p className="mt-1 max-w-xl text-xs leading-relaxed text-[var(--trc-ink-muted)]">
            Pay the platform directly with Paystack or Korapay at a fixed rate of
            {" "}<strong className="text-emerald-200">₦{rate.toFixed(2)} per TRC</strong>.
            Successful payments credit your ordinary TRC wallet. No trader negotiation is needed.
          </p>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-[10px] font-semibold text-[var(--trc-ink-muted)]">
            <span className="inline-flex items-center gap-1"><CheckCircle2 className="h-3 w-3 text-emerald-300" /> Provider verification</span>
            <span className="inline-flex items-center gap-1"><CheckCircle2 className="h-3 w-3 text-emerald-300" /> Treasury-backed inventory</span>
            <span className="inline-flex items-center gap-1"><CheckCircle2 className="h-3 w-3 text-emerald-300" /> Wallet credit after confirmation</span>
          </div>
        </div>

        <div className="rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-2)]/70 p-3.5">
          {!signedIn ? (
            <div className="space-y-2">
              <p className="text-sm font-bold text-[var(--trc-ink)]">Sign in to buy directly</p>
              <Link
                href="/auth?mode=login&next=/marketplace/buy"
                className="trc-gold-btn inline-flex min-h-10 items-center justify-center gap-2 rounded-lg px-4 text-xs"
              >
                Sign in to continue <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : !anyProviderEnabled ? (
            <p className="text-sm text-amber-200">Direct card checkout is temporarily unavailable. P2P offers remain below.</p>
          ) : (
            <div className="space-y-3">
              <label className="block text-xs font-bold text-[var(--trc-ink-soft)]">
                TRC Coin quantity
                <input
                  type="number"
                  min="1"
                  step="0.0001"
                  inputMode="decimal"
                  value={coinQty}
                  onChange={(event) => setCoinQty(event.target.value)}
                  className="trc-field mt-1.5 min-h-11 w-full rounded-lg px-3 font-mono text-sm"
                />
              </label>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-[var(--trc-ink-soft)]" htmlFor="trc-direct-provider">
                  Payment provider
                </label>
                <select
                  id="trc-direct-provider"
                  value={provider}
                  onChange={(event) => setProvider(event.target.value as Provider)}
                  className="trc-field min-h-9 rounded-lg px-3 text-xs"
                >
                  <option value="paystack" disabled={!paystackEnabled}>Paystack {!paystackEnabled ? "(unavailable)" : ""}</option>
                  <option value="korapay" disabled={!korapayEnabled}>Korapay {!korapayEnabled ? "(unavailable)" : ""}</option>
                </select>
              </div>
              <div className="flex items-end justify-between border-t border-[var(--trc-border)] pt-2">
                <span className="text-xs text-[var(--trc-ink-muted)]">You pay</span>
                <strong className="font-mono text-xl font-black text-[var(--trc-ink)]">
                  {amount == null ? "—" : `₦${amount.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`}
                </strong>
              </div>
              {provider === "paystack" && amount != null && !paystackAmountValid ? (
                <p className="text-[11px] text-amber-200">Paystack minimum is ₦50.00. Increase your quantity to at least 45.4545 TRC at the current ₦1.10 rate.</p>
              ) : null}
              {provider === "korapay" && amount != null && !korapayAmountValid ? (
                <p className="text-[11px] text-amber-200">Korapay requires a whole-naira amount. Change the quantity until the total has no kobo.</p>
              ) : null}
              {error ? <p role="alert" className="text-xs text-rose-300">{error}</p> : null}
              <button
                type="button"
                onClick={checkout}
                disabled={busy || amount == null || !providerEnabled || (provider === "paystack" && !paystackAmountValid) || (provider === "korapay" && !korapayAmountValid)}
                className="trc-gold-btn inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg px-4 text-xs font-black disabled:cursor-not-allowed disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <CreditCard className="h-4 w-4" />}
                {busy ? "Opening secure checkout…" : "Buy TRC Coin"}
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
