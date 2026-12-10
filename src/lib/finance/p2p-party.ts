export type P2pDirection = "user_buys" | "user_sells";
export type MarketplaceMode = "buy" | "sell";

export type CustomerOrderAction =
  | "submit_proof"
  | "confirm_release"
  | "wait_for_trader_release"
  | "wait_for_trader_proof"
  | "none";

/** Customer-side action allowed by trc_p2p_submit_proof and trc_p2p_confirm_release. */
export function customerOrderAction(
  direction: P2pDirection,
  status: string
): CustomerOrderAction {
  if (direction === "user_buys" && status === "payment_pending") return "submit_proof";
  if (direction === "user_buys" && status === "proof_submitted") return "wait_for_trader_release";
  if (direction === "user_sells" && status === "payment_pending") return "wait_for_trader_proof";
  if (direction === "user_sells" && status === "proof_submitted") return "confirm_release";
  return "none";
}

/** Dispute RPC accepts these statuses. A disputed order stays status-only for the member. */
export function customerCanDispute(status: string): boolean {
  return status === "payment_pending" || status === "proof_submitted";
}

export function offerPaymentMethods(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((item): item is string => typeof item === "string" && item.trim().length > 0);
}

/** Exact offer method only. A filter substring must not be sent as p_payment_method. */
export function exactOfferPaymentMethod(
  methods: readonly string[] | null | undefined,
  selected: string | null | undefined
): string | null {
  const choice = (selected ?? "").trim();
  if (!choice) return null;
  return (methods ?? []).find((method) => method === choice) ?? null;
}

export function p2pOrderIdempotencyKey(input: {
  offerId: string;
  customerUserId: string;
  qty: string;
  method: string;
  rate: string | number;
  nonce?: string;
}): string {
  const base = `p2p:${input.offerId}:${input.customerUserId}:${input.qty}:${input.method}:${input.rate}`;
  const cleanNonce = input.nonce?.trim();
  return cleanNonce ? `${base}:${cleanNonce}` : base;
}

export function openedOrderMessage(mode: MarketplaceMode, method: string): string {
  if (mode === "buy") {
    return `Order opened. Pay the trader by ${method}, then submit proof on your orders.`;
  }
  return `Order opened. The trader pays you by ${method}. Confirm release on your orders after their proof arrives.`;
}
