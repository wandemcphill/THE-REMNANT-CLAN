"use client";

import { useState, useTransition } from "react";
import { Gift, Loader2 } from "lucide-react";
import type { TrcPageContext } from "@/lib/interactions/types";

export function GiftButton({
  beneficiaryProfileId,
  signedIn,
  context,
  boxEventId,
  boxApplicationId,
  programmeCode = "standard_member_gift",
  beneficiaryLabel,
}: {
  beneficiaryProfileId: string;
  signedIn: boolean;
  context?: TrcPageContext;
  boxEventId?: string;
  boxApplicationId?: string;
  programmeCode?: string;
  /** Display who receives the gift (person, not company treasury). */
  beneficiaryLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("10");
  const [anonymous, setAnonymous] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function send() {
    if (!signedIn) {
      setError("Sign in to gift");
      return;
    }
    startTransition(async () => {
      setError(null);
      setOk(null);
      const res = await fetch("/api/gifts/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Number(amount),
          beneficiaryProfileId,
          idempotencyKey: `gift-${beneficiaryProfileId}-${Date.now()}-${amount}`,
          // Host/programme attribution is derived server-side from box_application_id.
          programmeCode: boxApplicationId ? undefined : programmeCode,
          publicAnonymous: anonymous,
          contentType: context?.contentType,
          contentId: context?.contentId,
          boxEventId,
          boxApplicationId,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Gift failed");
        return;
      }
      setOk(
        `Sent. Beneficiary +${data.gift?.beneficiary_amount ?? ""} Withdrawable Prize TRC (platform fee applied).`
      );
      setOpen(false);
    });
  }

  return (
    <div className="inline-flex flex-col gap-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-100"
      >
        <Gift className="h-3.5 w-3.5" />
        {beneficiaryLabel ? `Gift ${beneficiaryLabel}` : "Gift TRC"}
      </button>
      {open ? (
        <div className="rounded-xl border border-zinc-700 bg-zinc-950/90 p-3 text-xs text-zinc-300">
          {beneficiaryLabel ? (
            <p className="mb-2 text-zinc-300">
              Beneficiary: <span className="text-amber-100">{beneficiaryLabel}</span>
              <span className="block text-zinc-500">
                Gifts credit this person&apos;s wallet — not the company treasury.
              </span>
            </p>
          ) : null}
          <p className="mb-2 text-zinc-400">
            Debits Ordinary TRC only. Platform commission is always applied.
          </p>
          <input
            type="number"
            min="1"
            step="1"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            className="mb-2 w-full rounded-md border border-zinc-700 bg-zinc-900 px-2 py-1.5 font-mono"
          />
          <label className="mb-2 flex items-center gap-2">
            <input
              type="checkbox"
              checked={anonymous}
              onChange={(e) => setAnonymous(e.target.checked)}
            />
            Hide my name publicly
          </label>
          <button
            type="button"
            disabled={pending}
            onClick={send}
            className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-3 py-1.5 font-semibold text-amber-100"
          >
            {pending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Confirm gift
          </button>
        </div>
      ) : null}
      {error ? <p className="text-xs text-rose-300">{error}</p> : null}
      {ok ? <p className="text-xs text-emerald-300">{ok}</p> : null}
    </div>
  );
}
