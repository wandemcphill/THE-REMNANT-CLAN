"use client";

import { useRef, useState } from "react";
import { Gift, Loader2 } from "lucide-react";
import {
  resolveGiftAttempt,
  type GiftAttempt,
} from "@/lib/finance/gift-attempt";
import type { TrcPageContext } from "@/lib/interactions/types";

function newGiftRandom(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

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
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const attemptRef = useRef<GiftAttempt | null>(null);

  function send() {
    if (!signedIn) {
      setError("Sign in to gift");
      return;
    }
    if (sendingRef.current) return;

    let attempt: GiftAttempt;
    try {
      attempt = resolveGiftAttempt(
        attemptRef.current,
        {
          beneficiaryProfileId,
          amount,
          boxApplicationId,
          programmeCode,
          contentType: context?.contentType,
          contentId: context?.contentId,
        },
        newGiftRandom()
      );
    } catch (err) {
      setOk(null);
      setError(err instanceof Error ? err.message : "Enter a valid TRC amount");
      return;
    }

    attemptRef.current = attempt;
    sendingRef.current = true;
    setSending(true);
    setError(null);
    setOk(null);

    void (async () => {
      try {
        const res = await fetch("/api/gifts/send", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            amount: Number(amount),
            beneficiaryProfileId,
            idempotencyKey: attempt.idempotencyKey,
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
          setError(
            data.error || "Gift failed. Confirm again to retry this same gift."
          );
          return;
        }
        attemptRef.current = null;
        const gift = data.gift ?? {};
        const credited = gift.beneficiary_amount ?? "";
        setOk(
          gift.idempotent
            ? `Already sent. Beneficiary +${credited} Withdrawable Prize TRC. No second debit.`
            : `Sent. Beneficiary +${credited} Withdrawable Prize TRC (platform fee applied).`
        );
        setOpen(false);
      } catch {
        setError("Gift failed. Confirm again to retry this same gift.");
      } finally {
        sendingRef.current = false;
        setSending(false);
      }
    })();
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
        <div className="trc-card rounded-xl p-3 text-xs">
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
            Confirm again retries this amount; changing the amount starts a new gift.
          </p>
          <input
            type="number"
            min="1"
            step="1"
            value={amount}
            disabled={sending}
            onChange={(e) => setAmount(e.target.value)}
            className="mb-2 w-full trc-field px-2 py-1.5 font-mono"
          />
          <label className="mb-2 flex items-center gap-2">
            <input
              type="checkbox"
              checked={anonymous}
              disabled={sending}
              onChange={(e) => setAnonymous(e.target.checked)}
            />
            Hide my name publicly
          </label>
          <button
            type="button"
            disabled={sending}
            onClick={send}
            className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-3 py-1.5 font-semibold text-amber-100 disabled:opacity-60"
          >
            {sending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            Confirm gift
          </button>
        </div>
      ) : null}
      {error ? <p className="text-xs text-rose-300">{error}</p> : null}
      {ok ? <p className="text-xs text-emerald-300">{ok}</p> : null}
    </div>
  );
}
