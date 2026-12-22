import type { DirectMemberPurchaseOrder } from "@/lib/finance/member-purchase";
import { formatTrcCoin } from "@/lib/finance/money";

export type DirectMemberPurchaseReturnNotice = {
  tone: "success" | "info" | "warning" | "error";
  title: string;
  message: string;
  order: DirectMemberPurchaseOrder | null;
};

export function directMemberPurchaseReturnNotice(
  purchaseRef: string | null | undefined,
  orders: ReadonlyArray<DirectMemberPurchaseOrder>
): DirectMemberPurchaseReturnNotice | null {
  const ref = purchaseRef?.trim();
  if (!ref) return null;

  const order = orders.find((row) => row.internal_reference === ref) ?? null;
  if (!order) {
    return {
      tone: "warning",
      title: "Direct purchase return",
      message: `No direct purchase matching ${ref} was found on this wallet. The provider webhook may still be processing; refresh your wallet shortly.`,
      order: null,
    };
  }

  const qty = formatTrcCoin(order.coin_qty);
  if (order.status === "settled") {
    return {
      tone: "success",
      title: "TRC Coin purchase successful",
      message: `${qty} TRC has been credited to your ordinary wallet from ${order.provider}.`,
      order,
    };
  }
  if (order.status === "payment_pending" || order.status === "inventory_reserved") {
    return {
      tone: "info",
      title: "Payment confirmation pending",
      message: `${order.internal_reference} is awaiting ${order.provider} confirmation. Your ${qty} TRC will appear in your wallet only after payment is verified.`,
      order,
    };
  }
  if (order.status === "failed" || order.status === "expired" || order.status === "cancelled") {
    return {
      tone: "error",
      title: "Direct purchase not completed",
      message: `${order.internal_reference} ended as ${order.status}. No TRC was credited to your wallet.`,
      order,
    };
  }
  return {
    tone: "warning",
    title: "Direct purchase under review",
    message: `${order.internal_reference} is marked ${order.status.replaceAll("_", " ")}. Your wallet will update after review.`,
    order,
  };
}
