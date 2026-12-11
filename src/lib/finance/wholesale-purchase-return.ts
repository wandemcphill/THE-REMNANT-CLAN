import type { TrcCoinPurchaseOrder, TrcPurchaseOrderStatus } from "@/lib/finance/types";
import { formatTrcCoin } from "@/lib/finance/money";

export type WholesalePurchaseReturnNotice = {
  tone: "success" | "info" | "warning" | "error";
  title: string;
  message: string;
  order: TrcCoinPurchaseOrder | null;
};

/**
 * FUND-06: interpret `/wallet?purchase=<internal_reference>` after gateway return.
 */
export function wholesalePurchaseReturnNotice(
  purchaseRef: string | null | undefined,
  orders: ReadonlyArray<TrcCoinPurchaseOrder>
): WholesalePurchaseReturnNotice | null {
  const ref = purchaseRef?.trim();
  if (!ref) return null;

  const order = orders.find((row) => row.internal_reference === ref) ?? null;
  if (!order) {
    return {
      tone: "warning",
      title: "Purchase return",
      message: `No wholesale order matching ${ref} on this wallet. Sign in as the trader who started checkout, or wait for settlement to appear under Purchase orders.`,
      order: null,
    };
  }

  const qty = formatTrcCoin(order.coin_qty);
  const status = order.status as TrcPurchaseOrderStatus;
  if (status === "settled") {
    return {
      tone: "success",
      title: "Wholesale settled",
      message: `${qty} TRC for ${order.internal_reference} is settled on your trader wallet.`,
      order,
    };
  }
  if (status === "payment_verified" || status === "inventory_reserved" || status === "payment_pending") {
    return {
      tone: "info",
      title: "Wholesale in progress",
      message: `${order.internal_reference} is ${status.replaceAll("_", " ")}. ${qty} TRC will credit when the provider settles.`,
      order,
    };
  }
  if (status === "manual_review") {
    return {
      tone: "warning",
      title: "Wholesale needs review",
      message: `${order.internal_reference} is in manual review (${qty} TRC).`,
      order,
    };
  }
  if (status === "failed" || status === "expired" || status === "cancelled" || status === "reversed") {
    return {
      tone: "error",
      title: "Wholesale not completed",
      message: `${order.internal_reference} ended as ${status.replaceAll("_", " ")}. No trader credit was posted for this attempt.`,
      order,
    };
  }
  return {
    tone: "info",
    title: "Wholesale purchase",
    message: `${order.internal_reference}: ${status} · ${qty} TRC.`,
    order,
  };
}
