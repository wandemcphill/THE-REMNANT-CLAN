"use client";

import { useState } from "react";
import { EmptyState } from "@/components/ui/StatePrimitives";
import { formatNgn } from "@/lib/finance/money";
import { decideWholesaleCheckout } from "@/lib/finance/wholesale-attempt";

const WHOLESALE_ATTEMPT_KEY = "trc.wholesale.checkout.idempotency";

function readOrCreateAttemptKey(): string {
  try {
    const existing = sessionStorage.getItem(WHOLESALE_ATTEMPT_KEY);
    if (existing) return existing;
    const next = crypto.randomUUID();
    sessionStorage.setItem(WHOLESALE_ATTEMPT_KEY, next);
    return next;
  } catch {
    return crypto.randomUUID();
  }
}

function replaceAttemptKey(): string {
  const next = crypto.randomUUID();
  try {
    sessionStorage.setItem(WHOLESALE_ATTEMPT_KEY, next);
  } catch {
    /* The next mount will mint again if storage is unavailable. */
  }
  return next;
}

type Provider = "paystack" | "korapay";

export function TraderWholesaleClient({
  sellRate,
  paymentMode,
  paystackEnabled,
  korapayEnabled,
  minQty,
  maxQty,
  manualBankName,
  manualAccountNumber,
  manualAccountName,
  manualInstructions,
}: {
  sellRate: string | number | null;
  paymentMode: string | null;
  paystackEnabled: boolean;
  korapayEnabled: boolean;
  minQty: string | number | null;
  maxQty: string | number | null;
  manualBankName: string | null;
  manualAccountNumber: string | null;
  manualAccountName: string | null;
  manualInstructions: string | null;
}) {
  const providers: Provider[] = [];
  if (paymentMode === "automatic" && paystackEnabled) providers.push("paystack");
  if (paymentMode === "automatic" && korapayEnabled) providers.push("korapay");

  const [qty, setQty] = useState("");
  const [provider, setProvider] = useState<Provider>(providers[0] || "paystack");
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function checkout(e: React.FormEvent) {
    e.preventDefault();
    if (!qty.trim()) {
      setMsg("Enter a coin quantity.");
      return;
    }
    setBusy(true);
    setMsg(null);
    const idempotencyKey = readOrCreateAttemptKey();
    const response = await fetch("/api/finance/wholesale/checkout", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        coinQty: qty.trim(),
        provider,
        idempotencyKey,
      }),
    });
    const body = (await response.json().catch(() => null)) as {
      error?: string;
      checkoutUrl?: string | null;
      reference?: string;
      status?: string;
      needsReconciliation?: boolean;
    } | null;
    setBusy(false);
    const decision = decideWholesaleCheckout({
      ok: response.ok,
      status: body?.status,
      checkoutUrl: body?.checkoutUrl,
      reference: body?.reference,
      needsReconciliation: body?.needsReconciliation,
      error: body?.error,
    });
    if (decision.mintNextKey) {
      replaceAttemptKey();
    }
    if (!decision.followCheckout || !body?.checkoutUrl) {
      setMsg(decision.message);
      return;
    }
    window.location.assign(body.checkoutUrl);
  }

  return (
    <div className="space-y-6">
      <section className="trc-card-glow trc-fade-in space-y-4 rounded-3xl p-5 sm:p-6">
        <div>
          <div className="trc-eyebrow">Wholesale rate</div>
          <div className="mt-2 font-display text-2xl font-bold text-amber-200">
            {sellRate == null ? "Not set" : `${formatNgn(sellRate)} / coin`}
          </div>
        </div>
        <p className="text-xs text-zinc-500">
          Payment mode {paymentMode || "unknown"}
          {minQty != null ? ` · Min ${minQty}` : ""}
          {maxQty != null ? ` · Max ${maxQty}` : ""}. The server snapshots the rate. The browser
          does not set the price.
        </p>

        {paymentMode === "paused" ? (
          <p className="text-amber-200" role="status">
            Wholesale purchases are paused.
          </p>
        ) : null}

        {paymentMode === "automatic" && providers.length === 0 ? (
          <EmptyState
            eyebrow="Wholesale"
            title="No automatic provider is enabled"
            description="Automatic settlement providers are currently disabled by platform settings."
          />
        ) : null}

        {providers.length > 0 ? (
          <form onSubmit={checkout} className="max-w-md space-y-4">
            <label className="block text-xs text-zinc-400">
              TRC Coin quantity
              <input
                required
                inputMode="decimal"
                className="mt-1 trc-field"
                value={qty}
                onChange={(e) => setQty(e.target.value)}
              />
            </label>
            <label className="block text-xs text-zinc-400">
              Provider
              <select
                className="mt-1 trc-field"
                value={provider}
                onChange={(e) => setProvider(e.target.value as Provider)}
              >
                {providers.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </label>
            {provider === "korapay" ? (
              <p className="text-xs text-zinc-500">
                Korapay needs a quantity that produces a whole naira amount.
              </p>
            ) : null}
            <button
              type="submit"
              disabled={busy}
              className="trc-gold-btn inline-flex items-center justify-center rounded-xl px-4 text-sm disabled:opacity-50"
            >
              {busy ? "Opening checkout…" : "Continue to checkout"}
            </button>
          </form>
        ) : null}

        {msg ? (
          <p className="text-amber-200" role="status">
            {msg}
          </p>
        ) : null}
      </section>

      {paymentMode === "manual" ? (
        <section className="trc-card max-w-lg space-y-4 rounded-3xl p-5 text-zinc-300 sm:p-6">
          <div className="trc-eyebrow">Manual settlement</div>
          <p>Automatic checkout is off. Pay the treasury account, then wait for staff confirmation.</p>
          <div className="trc-row">
            <p className="text-zinc-100">
              {manualBankName || "Bank not published"} · {manualAccountName || "Account name not published"}
            </p>
            <p className="mt-1 font-mono text-amber-200">{manualAccountNumber || "—"}</p>
          </div>
          {manualInstructions ? <p className="text-zinc-400">{manualInstructions}</p> : null}
        </section>
      ) : null}
    </div>
  );
}
