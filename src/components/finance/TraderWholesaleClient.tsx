"use client";

import { useState } from "react";
import { formatNgn } from "@/lib/finance/money";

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
  const [idempotencyKey, setIdempotencyKey] = useState(() => crypto.randomUUID());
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
      checkoutUrl?: string;
      reference?: string;
      fiatAmount?: string | number;
    } | null;
    setBusy(false);
    if (!response.ok || !body?.checkoutUrl) {
      setMsg(body?.error || "Checkout failed.");
      return;
    }
    window.location.assign(body.checkoutUrl);
  }

  return (
    <div>
      <p className="font-mono text-amber-200">
        {sellRate == null ? "Wholesale rate is not set" : `${formatNgn(sellRate)} / coin`}
      </p>
      <p className="mt-2 text-xs text-zinc-500">
        Payment mode {paymentMode || "unknown"}
        {minQty != null ? ` · Min ${minQty}` : ""}
        {maxQty != null ? ` · Max ${maxQty}` : ""}. The server snapshots the rate. The browser
        does not set the price.
      </p>

      {paymentMode === "paused" ? (
        <p className="mt-6 text-sm text-amber-200" role="status">
          Wholesale purchases are paused.
        </p>
      ) : null}

      {paymentMode === "manual" ? (
        <div className="mt-6 max-w-lg border border-zinc-800 px-4 py-4 text-sm text-zinc-300">
          <p>Automatic checkout is off. Pay the treasury account, then wait for staff confirmation.</p>
          <p className="mt-3 text-zinc-100">
            {manualBankName || "Bank not published"} · {manualAccountName || "Account name not published"}
          </p>
          <p className="mt-1 font-mono text-amber-200">{manualAccountNumber || "—"}</p>
          {manualInstructions ? <p className="mt-3 text-zinc-400">{manualInstructions}</p> : null}
        </div>
      ) : null}

      {paymentMode === "automatic" && providers.length === 0 ? (
        <p className="mt-6 text-sm text-zinc-500">No automatic provider is enabled.</p>
      ) : null}

      {providers.length > 0 ? (
        <form onSubmit={checkout} className="mt-6 max-w-md space-y-3">
          <label className="block text-xs text-zinc-400">
            TRC Coin quantity
            <input
              required
              inputMode="decimal"
              className="mt-1 w-full border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
          </label>
          <label className="block text-xs text-zinc-400">
            Provider
            <select
              className="mt-1 w-full border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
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
            className="bg-amber-500 px-4 py-2 text-sm font-medium text-zinc-950 disabled:opacity-50"
          >
            {busy ? "Opening checkout…" : "Continue to checkout"}
          </button>
        </form>
      ) : null}

      {msg ? (
        <p className="mt-4 text-sm text-amber-200" role="status">
          {msg}
        </p>
      ) : null}
    </div>
  );
}
