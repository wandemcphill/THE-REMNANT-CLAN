import { createHmac, timingSafeEqual } from "node:crypto";
import {
  koboToNgn,
  ngnToKobo,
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

const PAYSTACK_BASE = "https://api.paystack.co";

function secretKey(): string {
  const key = process.env.PAYSTACK_SECRET_KEY?.trim();
  if (!key) throw new Error("PAYSTACK_SECRET_KEY is not configured");
  return key;
}

function mapStatus(raw: string | undefined): ProviderPaymentStatus {
  const s = (raw || "").toLowerCase();
  if (s === "success") return "success";
  if (s === "pending" || s === "ongoing" || s === "processing") return "pending";
  if (s === "reversed" || s === "chargeback") return "reversed";
  return "failed";
}

function mapEvent(event: string): ProviderEventType {
  switch (event) {
    case "charge.success":
      return "settled";
    case "charge.failed":
      return "failed";
    case "charge.dispute.create":
      return "disputed";
    case "refund.processed":
      return "refunded";
    default:
      return "ignored";
  }
}

export class PaystackProviderAdapter implements PaymentProviderAdapter {
  key = "paystack" as const;

  async initializeCheckout(input: {
    email: string;
    amountNgn: string;
    reference: string;
    customerName?: string;
    callbackUrl?: string;
    metadata?: Record<string, unknown>;
    narration?: string;
  }): Promise<CheckoutSession> {
    void input.narration;
    const amountKobo = ngnToKobo(input.amountNgn);
    const body: Record<string, unknown> = {
      email: input.email,
      amount: amountKobo,
      currency: "NGN",
      reference: input.reference,
      metadata: {
        ...(input.metadata || {}),
        order_reference: input.reference,
        purchase_order_reference: input.reference,
      },
    };
    if (input.callbackUrl) body.callback_url = input.callbackUrl;

    let res: Response;
    try {
      res = await fetch(`${PAYSTACK_BASE}/transaction/initialize`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secretKey()}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
      });
    } catch (err) {
      throw new ProviderInitError(
        err instanceof Error ? err.message : "Paystack initialize network failure",
        { definitive: false }
      );
    }
    const json = (await res.json()) as {
      status?: boolean;
      message?: string;
      data?: { authorization_url?: string; access_code?: string; reference?: string };
    };
    if (!res.ok || !json.status || !json.data?.authorization_url) {
      const definitive = res.status >= 400 && res.status < 500;
      throw new ProviderInitError(json.message || "Paystack initialize failed", {
        definitive,
        statusCode: res.status,
      });
    }
    return {
      provider: "paystack",
      reference: json.data.reference || input.reference,
      checkout_url: json.data.authorization_url,
      access_code: json.data.access_code ?? null,
      raw: json,
    };
  }

  async verifyPayment(reference: string): Promise<PaymentVerification> {
    const res = await fetch(
      `${PAYSTACK_BASE}/transaction/verify/${encodeURIComponent(reference)}`,
      {
        headers: { Authorization: `Bearer ${secretKey()}` },
      }
    );
    const json = (await res.json()) as {
      status?: boolean;
      message?: string;
      data?: {
        status?: string;
        amount?: number;
        currency?: string;
        fees?: number;
        reference?: string;
      };
    };
    if (!res.ok || !json.status || !json.data) {
      throw new Error(json.message || "Paystack verify failed");
    }
    const amountKobo = Number(json.data.amount || 0);
    return {
      provider: "paystack",
      reference: json.data.reference || reference,
      status: mapStatus(json.data.status),
      amount_ngn: koboToNgn(amountKobo),
      currency: (json.data.currency || "NGN").toUpperCase(),
      processor_fee_ngn:
        typeof json.data.fees === "number" ? koboToNgn(json.data.fees) : null,
      raw: json,
    };
  }

  verifyWebhookSignature(
    rawBody: string | Buffer,
    signatureHeader: string | null
  ): boolean {
    if (!signatureHeader) return false;
    const body = typeof rawBody === "string" ? Buffer.from(rawBody, "utf8") : rawBody;
    const digest = createHmac("sha512", secretKey()).update(body).digest("hex");
    const presented = signatureHeader.trim().toLowerCase();
    const left = Buffer.from(digest);
    const right = Buffer.from(presented);
    if (left.length !== right.length) return false;
    return timingSafeEqual(left, right);
  }

  /** Accept current Paystack-Signature and legacy x-paystack-signature. */
  pickSignatureHeader(headers: Headers): string | null {
    return (
      headers.get("paystack-signature") ||
      headers.get("Paystack-Signature") ||
      headers.get("x-paystack-signature")
    );
  }

  parseWebhook(payload: unknown): ProviderEvent {
    const body = payload as {
      event?: string;
      data?: {
        id?: number | string;
        reference?: string;
        amount?: number;
        currency?: string;
      };
    };
    const event = body.event || "";
    const isPayout = event.startsWith("transfer.");
    return {
      provider: "paystack",
      event_type: mapEvent(event),
      provider_event_id: body.data?.id != null ? String(body.data.id) : null,
      provider_reference: body.data?.reference ?? null,
      amount_ngn:
        typeof body.data?.amount === "number"
          ? koboToNgn(body.data.amount)
          : null,
      currency: body.data?.currency?.toUpperCase() ?? null,
      is_payout: isPayout,
      raw: payload,
    };
  }
}

export const paystackProvider = new PaystackProviderAdapter();
