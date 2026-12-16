"use client";

import { useCallback, useRef, useState } from "react";
import { PaymentConfirmModal } from "@/games/trc-penalty-clash/ui/PaymentConfirmModal";
import "@/games/trc-penalty-clash/styles/penalty-clash.css";
import { newIdempotencyKey, type PcApiResult } from "./api";

export type PaidCategory = "private_room" | "tournament_creation" | "career_access";

export interface PaidRequest<T> {
  category: PaidCategory;
  title: string;
  description: string;
  /** Server-quoted amount shown to the member. Sent back as `expectedAmount` so a stale quote is rejected (409). */
  amount: number;
  pricingVersion: number;
  /** Performs the API call. Must send `{confirm:true, expectedAmount, idempotencyKey}`. */
  run: (paid: { confirm: true; expectedAmount: number; idempotencyKey: string }) => Promise<PcApiResult<T>>;
  onSuccess: (data: T) => void;
}

interface Pending<T> extends PaidRequest<T> {
  key: string;
}

/**
 * Explicit-confirmation payment flow. One idempotency key is minted per confirmed intent and reused for every retry of
 * that intent (a double click or a network retry can never charge twice). Free actions run without a dialog.
 */
export function usePaidFlow(opts: { balance: number | null; onPriceChanged: () => void }) {
  const [pending, setPending] = useState<Pending<unknown> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const inflight = useRef(false);

  const execute = useCallback(
    async <T,>(req: PaidRequest<T>, key: string) => {
      if (inflight.current) return;
      inflight.current = true;
      setBusy(true);
      setError(null);
      const result = await req.run({ confirm: true, expectedAmount: req.amount, idempotencyKey: key });
      inflight.current = false;
      setBusy(false);
      if (result.ok) {
        setPending(null);
        req.onSuccess(result.data);
        return;
      }
      if (result.code === "price_changed") {
        setPending(null);
        opts.onPriceChanged();
        setError("The price changed. Review the updated price and confirm again.");
        return;
      }
      setError(result.error);
    },
    [opts],
  );

  const request = useCallback(
    <T,>(req: PaidRequest<T>) => {
      const key = newIdempotencyKey(`pc-${req.category}`);
      setError(null);
      if (req.amount <= 0) {
        void execute(req, key);
        return;
      }
      setPending({ ...req, key } as Pending<unknown>);
    },
    [execute],
  );

  const modal = (
    <PaymentConfirmModal
      pending={
        pending
          ? {
              idempotencyKey: pending.key,
              category: pending.category,
              title: pending.title,
              description: pending.description,
              amount: pending.amount,
              onConfirm: () => {
                if (!busy) void execute(pending, pending.key);
              },
            }
          : null
      }
      currentBalance={opts.balance ?? 0}
      adapterLabel="TRC Coin ledger"
      isDevelopmentAdapter={false}
      errorText={error}
      onCancel={() => {
        if (!busy) {
          setPending(null);
          setError(null);
        }
      }}
    />
  );

  return { request, modal, busy, error, clearError: () => setError(null) };
}
