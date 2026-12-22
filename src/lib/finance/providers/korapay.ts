import { createHmac, timingSafeEqual } from "node:crypto";
import {
  normalizeNgnAmount,
  ngnToKorapayMajorUnits,
} from "@/lib/finance/money";
import type {
  CheckoutSession,
  PaymentProviderAdapter,
  PaymentVerification,
  ProviderEvent,
  ProviderEventType,
  ProviderPaymentStatus,
} from "@/lib/finance/providers/base";
import { ProviderInitError } from "@/lib/finance/providers/errors";

const KORAPAY_BASE = "https://api.korapay.com/merchant/api/v1";

function secretKey(): string {
  const key = process.env.KORAPAY_SECRET_KEY?.trim();
  if (!key) throw new Error("KORAPAY_SECRET_KEY is not configured");
  return key;
}

function webhookSecret(): string {
  return process.env.KORAPAY_WEBHOOK_SECRET?.trim() || secretKey();
}

function normalizeForJs(val: unknown): unknown {
  if (Array.isArray(val)) return val.map(normalizeForJs);
  if (val && typeof val === "object") {
    const obj = val as Record<string, unknown>;
    const intKeys: Array<[number, string]> = [];
    const strKeys: string[] = [];
    for (const k of Object.keys(obj)) {
      if (/^(0|[1-9]\d*)$/.test(k) && Number(k) < 2 ** 32 - 1) {
        intKeys.push([Number(k), k]);
      } else {
        strKeys.push(k);
      }
    }
    intKeys.sort((a, b) => a[0] - b[0]);
    const ordered = [...intKeys.map(([, k]) => k), ...strKeys];
    const out: Record<string, unknown> = {};
    for (const k of ordered) out[k] = normalizeForJs(obj[k]);
    return out;
  }
  if (typeof val === "number" && Number.isInteger(val)) return val;
  return val;
}

/** Match GTEX / Node JSON.stringify for Korapay HMAC payload.data signing. */
export function jsJsonStringify(value: unknown): string {
  return JSON.stringify(normalizeForJs(value));
}

function mapStatus(raw: string | undefined): ProviderPaymentStatus {
  const s = (raw || "").toLowerCase();
  if (s === "success" || s === "successful" || s === "completed") return "success";
  if (s === "pending" || s === "processing") return "pending";
  if (s === "reversed" || s === "chargeback") return "reversed";
  return "failed";
}

function mapEvent(event: string): ProviderEventType {
  const e = event.toLowerCase();
  if (e === "charge.success" || e === "collection.success") return "settled";
  if (e.includes("dispute")) return "disputed";
  if (e.startsWith("refund")) return "refunded";
  if (e.includes("fail")) return "failed";
  return "ignored";
}

export class KorapayProviderAdapter implements PaymentProviderAdapter {
  key = "korapay" as const;

  async initializeCheckout(input: {
    email: string;
    amountNgn: string;
    reference: string;
    customerName?: string;
    callbackUrl?: string;
    metadata?: Record<string, unknown>;
    narration?: string;
  }): Promise<CheckoutSession> {
    const amount = ngnToKorapayMajorUnits(input.amountNgn);
    const body: Record<string, unknown> = {
      amount,
      currency: "NGN",
      reference: input.reference,
      customer: {
        email: input.email,
        name: input.customerName || input.email,
      },
      narration: input.narration || "TRC Coin wholesale purchase",
      merchant_bears_cost: true,
      metadata: {
        ...(input.metadata || {}),
        order_reference: input.reference,
      },
    };
    if (input.callbackUrl) body.redirect_url = input.callbackUrl;
    const appUrl = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "");
    if (appUrl) body.notification_url = `${appUrl}/api/webhooks/korapay`;

    let res: Response;
    try {
      res = await fetch(`${KORAPAY_BASE}/charges/initialize`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secretKey()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
    } catch (err) {
      throw new ProviderInitError(
        err instanceof Error ? err.message : "Korapay initialize network failure",
        { definitive: false }
      );
    }
    const json = (await res.json()) as {
      status?: boolean;
      message?: string;
      data?: { checkout_url?: string; reference?: string };
    };
    if (!res.ok || !json.status || !json.data?.checkout_url) {
      const definitive = res.status >= 400 && res.status < 500;
      throw new ProviderInitError(json.message || "Korapay initialize failed", {
        definitive,
        statusCode: res.status,
      });
    }
    return {
      provider: "korapay",
      reference: json.data.reference || input.reference,
      checkout_url: json.data.checkout_url,
      raw: json,
    };
  }

  async verifyPayment(reference: string): Promise<PaymentVerification> {
    const res = await fetch(
      `${KORAPAY_BASE}/charges/${encodeURIComponent(reference)}`,
      { headers: { Authorization: `Bearer ${secretKey()}` } }
    );
    const json = (await res.json()) as {
      status?: boolean;
      message?: string;
      data?: {
        status?: string;
        amount?: number | string;
        amount_paid?: number | string;
        amount_accepted?: number | string;
        fee?: number | string;
        currency?: string;
        reference?: string;
        payment_reference?: string;
      };
    };
    if (!res.ok || !json.data) {
      throw new Error(json.message || "Korapay verify failed");
    }
    // Kora explicitly instructs merchants to credit using amount_accepted when
    // it is supplied; amount_paid may differ on bank-transfer under/overpayments.
    const acceptedAmount = json.data.amount_accepted ?? json.data.amount;
    const amount = normalizeNgnAmount(String(acceptedAmount ?? 0));
    return {
      provider: "korapay",
      reference:
        json.data.payment_reference || json.data.reference || reference,
      status: mapStatus(json.data.status),
      amount_ngn: amount,
      currency: (json.data.currency || "NGN").toUpperCase(),
      processor_fee_ngn:
        json.data.fee != null ? normalizeNgnAmount(String(json.data.fee)) : null,
      raw: json,
    };
  }

  verifyWebhookSignature(
    rawBody: string | Buffer,
    signatureHeader: string | null,
    dataObject?: unknown
  ): boolean {
    let data = dataObject;
    if (data === undefined) {
      try {
        const text = typeof rawBody === "string" ? rawBody : rawBody.toString("utf8");
        const parsed = JSON.parse(text) as { data?: unknown };
        data = parsed.data;
      } catch {
        return false;
      }
    }
    if (!signatureHeader || data === undefined || data === null || typeof data !== "object") {
      return false;
    }
    const canonical = jsJsonStringify(data);
    const digest = createHmac("sha256", webhookSecret())
      .update(canonical)
      .digest("hex")
      .toLowerCase();
    const left = Buffer.from(digest);
    const right = Buffer.from(signatureHeader.trim().toLowerCase());
    if (left.length !== right.length) return false;
    return timingSafeEqual(left, right);
  }

  // Adapter interface uses raw body; Korapay needs parsed data — see webhook route.
  parseWebhook(payload: unknown): ProviderEvent {
    const body = payload as {
      event?: string;
      data?: {
        reference?: string;
        payment_reference?: string;
        amount?: number;
        currency?: string;
        status?: string;
      };
    };
    const event = body.event || "";
    const isPayout =
      event.toLowerCase().startsWith("transfer") ||
      event.toLowerCase().includes("disburse");
    return {
      provider: "korapay",
      event_type: mapEvent(event),
      provider_event_id: null,
      // `reference` is the Kora transaction-query reference. Keep the legacy
      // payment_reference only as a fallback for older payload variants.
      provider_reference:
        body.data?.reference || body.data?.payment_reference || null,
      amount_ngn:
        body.data?.amount != null
          ? normalizeNgnAmount(String(body.data.amount))
          : null,
      currency: body.data?.currency?.toUpperCase() ?? null,
      is_payout: isPayout,
      raw: payload,
    };
  }
}

export const korapayProvider = new KorapayProviderAdapter();
