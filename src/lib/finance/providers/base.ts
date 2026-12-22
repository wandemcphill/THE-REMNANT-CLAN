export type ProviderPaymentStatus =
  | "success"
  | "pending"
  | "failed"
  | "reversed";

export type ProviderEventType =
  | "created"
  | "authorized"
  | "pending"
  | "captured"
  | "settled"
  | "failed"
  | "cancelled"
  | "refunded"
  | "chargeback"
  | "reversed"
  | "disputed"
  | "ignored";

export interface CheckoutSession {
  provider: "paystack" | "korapay";
  reference: string;
  checkout_url: string;
  access_code?: string | null;
  raw?: unknown;
}

export interface PaymentVerification {
  provider: "paystack" | "korapay";
  reference: string;
  status: ProviderPaymentStatus;
  amount_ngn: string;
  currency: string;
  processor_fee_ngn?: string | null;
  raw?: unknown;
}

export interface ProviderEvent {
  provider: "paystack" | "korapay";
  event_type: ProviderEventType;
  provider_event_id: string | null;
  provider_reference: string | null;
  amount_ngn: string | null;
  currency: string | null;
  is_payout: boolean;
  raw: unknown;
}

export interface PaymentProviderAdapter {
  key: "paystack" | "korapay";
  initializeCheckout(input: {
    email: string;
    amountNgn: string;
    reference: string;
    customerName?: string;
    callbackUrl?: string;
    metadata?: Record<string, unknown>;
    narration?: string;
  }): Promise<CheckoutSession>;
  verifyPayment(reference: string): Promise<PaymentVerification>;
  verifyWebhookSignature(rawBody: string | Buffer, signatureHeader: string | null): boolean;
  parseWebhook(payload: unknown): ProviderEvent;
}
