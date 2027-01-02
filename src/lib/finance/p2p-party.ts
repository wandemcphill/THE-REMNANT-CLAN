export type P2pDirection = "user_buys" | "user_sells";
export type MarketplaceMode = "buy" | "sell";
export type MarketplaceAssetUnit = "trc_coin" | "tiktok_coin";

export type CustomerOrderAction =
  | "submit_proof"
  | "submit_coin_transfer"
  | "confirm_release"
  | "confirm_payment"
  | "wait_for_trader_release"
  | "wait_for_trader_proof"
  | "wait_for_coin_transfer"
  | "none";

export type TraderOrderAction =
  | "submit_proof"
  | "submit_coin_transfer"
  | "confirm_release"
  | "confirm_payment"
  | "wait_for_customer_proof"
  | "wait_for_customer_release"
  | "wait_for_coin_transfer"
  | "none";

/**
 * Customer-side action allowed by trc_p2p_submit_proof,
 * trc_p2p_submit_asset_transfer (for TikTok Coin), and trc_p2p_confirm_release.
 */
export function customerOrderAction(
  direction: P2pDirection,
  status: string,
  assetUnit: MarketplaceAssetUnit = "trc_coin"
): CustomerOrderAction {
  if (assetUnit === "tiktok_coin") {
    if (direction === "user_buys") {
      if (status === "payment_pending") return "submit_proof";
      if (status === "proof_submitted") return "wait_for_coin_transfer";
      if (status === "asset_transferred") return "confirm_release";
      return "none";
    }
    if (status === "payment_pending") return "submit_coin_transfer";
    if (status === "asset_transferred") return "wait_for_trader_proof";
    if (status === "proof_submitted") return "confirm_release";
    return "none";
  }

  if (status === "payment_pending" || status === "payment_confirming") return "wait_for_trader_release";
  return "none";
}

/**
 * Trader-side action allowed by trc_p2p_submit_proof,
 * trc_p2p_submit_asset_transfer, and trc_p2p_confirm_release.
 */
export function traderOrderAction(
  direction: P2pDirection,
  status: string,
  assetUnit: MarketplaceAssetUnit = "trc_coin"
): TraderOrderAction {
  if (assetUnit === "tiktok_coin") {
    if (direction === "user_buys") {
      if (status === "payment_pending") return "wait_for_customer_proof";
      if (status === "proof_submitted") return "submit_coin_transfer";
      if (status === "asset_transferred") return "wait_for_customer_release";
      return "none";
    }
    if (status === "payment_pending") return "wait_for_coin_transfer";
    if (status === "asset_transferred") return "submit_proof";
    if (status === "proof_submitted") return "wait_for_customer_release";
    return "none";
  }

  if (status === "payment_pending" || status === "payment_confirming") return "confirm_payment";
  return "none";
}

/** Dispute RPC accepts active in-flight statuses before terminal release/refund. */
export function customerCanDispute(status: string): boolean {
  return (
    status === "payment_pending" ||
    status === "payment_confirming" ||
    status === "proof_submitted" ||
    status === "asset_transferred"
  );
}

/** Unpaid orders before any proof/transfer can be cleanly cancelled by customer. */
export function customerCanCancel(status: string): boolean {
  return status === "created" || status === "payment_pending";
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

export function assetLabel(assetUnit: MarketplaceAssetUnit | string | null | undefined): string {
  return assetUnit === "tiktok_coin" ? "TikTok Coins" : "TRC Coin";
}

export function openedOrderMessage(
  mode: MarketplaceMode,
  method: string,
  assetUnit: MarketplaceAssetUnit = "trc_coin"
): string {
  if (assetUnit === "tiktok_coin") {
    if (mode === "buy") {
      return `TikTok Coin order opened. Pay the trader via ${method}, submit fiat proof, and receive TikTok Coins to your @handle.`;
    }
    return `TikTok Coin sell order opened. Transfer TikTok Coins to the trader's @handle on your orders page so they can pay you via ${method}.`;
  }
  if (mode === "buy") {
    return `Your TRC Coin order is locked in escrow. Message the trader on WhatsApp and pay by ${method}. Only the trader confirms the transfer in TRC. Open a dispute before trader confirmation if you have not received the coins or payment. Once the trader confirms, TRC Coin is released instantly.`;
  }
  return `Your TRC Coin is locked in escrow. Message the trader on WhatsApp. The trader pays you by ${method} and confirms the transfer in TRC. Open a dispute before trader confirmation if the payout has not arrived. Once the trader confirms, TRC Coin is released instantly to the trader.`;
}


/** Convert a user-entered phone number to WhatsApp's international digits-only format. */
export function normalizeWhatsAppNumber(raw: string | null | undefined): string {
  const value = String(raw ?? "").trim();
  const hasInternationalPrefix = value.startsWith("+") || value.startsWith("00");
  const hasNigeriaCountryCode = value.startsWith("234");
  const hasNigeriaLocalPrefix = value.startsWith("0");
  let digits = value.replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  // Nigerian local numbers with a leading zero are normalized to country code 234.
  if (digits.startsWith("0")) digits = `234${digits.slice(1)}`;
  if (!hasInternationalPrefix && !hasNigeriaCountryCode && !hasNigeriaLocalPrefix) return "";
  return digits.length >= 8 && digits.length <= 15 ? digits : "";
}

export function whatsappChatUrl(
  phone: string | null | undefined,
  message: string
): string | null {
  const digits = normalizeWhatsAppNumber(phone);
  if (!digits) return null;
  return `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
}

export function formatCurrencyAmount(
  amount: string | number | null | undefined,
  currency = "NGN"
): string {
  const n = Number(amount ?? 0);
  const safe = Number.isFinite(n) ? n : 0;
  const code = (currency || "NGN").toUpperCase();
  const sym =
    code === "USD"
      ? "$"
      : code === "GBP"
        ? "£"
        : code === "EUR"
          ? "€"
          : code === "CAD"
            ? "CA$"
            : code === "AED"
              ? "AED "
              : "₦";
  return `${sym}${safe.toLocaleString("en-NG", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatOrderAssetAmount(
  qty: string | number | null | undefined,
  assetUnit: MarketplaceAssetUnit | string | null | undefined
): string {
  const n = Number(qty ?? 0);
  const formatted = (Number.isFinite(n) ? n : 0).toLocaleString("en-NG", {
    minimumFractionDigits: 0,
    maximumFractionDigits: 4,
  });
  return assetUnit === "tiktok_coin"
    ? `${formatted} TikTok Coins`
    : `${formatted} TRC`;
}
