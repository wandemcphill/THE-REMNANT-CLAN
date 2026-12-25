export type TrcCoinAssetUnit = "trc_coin";
export type TrcMarketplaceAssetUnit = "trc_coin" | "tiktok_coin";

export type TrcCoinAccountKind =
  | "treasury"
  | "treasury_reservation"
  | "user"
  | "user_escrow"
  | "user_promotional"
  | "user_withdrawable_prize"
  | "user_referral"
  | "user_daily_bonus"
  | "trader"
  | "trader_escrow"
  | "p2p_escrow"
  | "raffle_pool"
  | "prize_payable"
  | "platform_fee"
  | "promotional_allocation"
  | "opening_contra"
  | "system"
  | "company"
  | "ad_prize_reserve"
  | "burned"
  | "dm_escrow";

/** Member spend classes. Ordinary maps to legacy account_kind `user`. */
export type TrcMemberCoinClassification =
  | "ordinary"
  | "promotional"
  | "withdrawable_prize"
  | "referral"
  | "daily_bonus";

export type TrcCoinTxnStatus = "pending" | "committed" | "failed";

export type TrcPaymentMode = "automatic" | "manual" | "paused";

export type TrcPaymentProvider = "paystack" | "korapay" | "manual";

export type TrcPurchaseOrderStatus =
  | "created"
  | "inventory_reserved"
  | "payment_pending"
  | "payment_verified"
  | "settled"
  | "failed"
  | "expired"
  | "cancelled"
  | "reversed"
  | "manual_review";

export type TrcTraderStatus =
  | "draft"
  | "submitted"
  | "pending_review"
  | "approved"
  | "rejected"
  | "suspended"
  | "frozen";

export type TrcP2pOrderStatus =
  | "created"
  | "payment_pending"
  | "proof_submitted"
  | "asset_transferred"
  | "released"
  | "cancelled"
  | "expired"
  | "disputed"
  | "admin_released"
  | "admin_refunded";

export type TrcTradeDirection = "user_buys" | "user_sells";

export type TrcOfferSide = "sell" | "buy";

export interface TrcCoinWalletBucket {
  available: string | number;
  escrow_locked: string | number;
  reserved: string | number;
}

export interface TrcCoinWalletClassifications {
  ordinary: string | number;
  promotional: string | number;
  withdrawable_prize: string | number;
  referral?: string | number;
  daily_bonus?: string | number;
}

export interface TrcCoinWalletSummary {
  user_id: string;
  asset_unit: TrcCoinAssetUnit;
  /** Ordinary TRC (back-compat top-level available). */
  available: string | number;
  escrow_locked: string | number;
  reserved: string | number;
  lifetime_purchased: string | number;
  lifetime_received: string | number;
  lifetime_transferred: string | number;
  user?: TrcCoinWalletBucket;
  trader?: TrcCoinWalletBucket | null;
  classifications?: TrcCoinWalletClassifications;
}

export interface TrcCoinPostingInput {
  account_id?: string;
  account_code?: string;
  amount: string | number;
  asset_unit?: TrcCoinAssetUnit;
  reason?: string;
  source_tag?: string;
}

export interface TrcCoinPostTransactionInput {
  idempotency_key: string;
  reference: string;
  reason: string;
  source_tag?: string;
  actor_user_id?: string | null;
  counterparty_user_id?: string | null;
  external_reference?: string | null;
  metadata?: Record<string, unknown>;
  postings: TrcCoinPostingInput[];
}

export interface TrcCoinPostTransactionResult {
  ok: boolean;
  replayed: boolean;
  transaction_id: string;
  reference: string;
  status: TrcCoinTxnStatus;
  entries?: Array<{
    account_id: string;
    account_code: string;
    amount: string | number;
  }>;
}

export interface TrcCoinLedgerTransaction {
  id: string;
  reference: string;
  idempotency_key: string;
  status: TrcCoinTxnStatus;
  reason: string;
  source_tag: string | null;
  actor_user_id: string | null;
  counterparty_user_id: string | null;
  external_reference: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
  committed_at: string | null;
}

export interface TrcCoinPurchaseOrder {
  id: string;
  trader_user_id: string;
  asset_unit: TrcCoinAssetUnit;
  coin_qty: string | number;
  fiat_amount: string | number;
  wholesale_rate_snapshot: string | number;
  provider: TrcPaymentProvider;
  internal_reference: string;
  provider_reference: string | null;
  status: TrcPurchaseOrderStatus;
  expires_at: string | null;
  evidence_path: string | null;
  transfer_reference?: string | null;
  created_at: string;
  settled_at: string | null;
}

export interface TrcFinanceSettings {
  id: "trc";
  wholesale_sell_rate_ngn: string | number;
  direct_member_sell_rate_ngn?: string | number;
  wholesale_buyback_rate_ngn: string | number | null;
  payment_mode: TrcPaymentMode;
  paystack_enabled: boolean;
  korapay_enabled: boolean;
  high_value_approval_threshold: string | number | null;
  manual_bank_name: string | null;
  manual_account_number: string | null;
  manual_account_name: string | null;
  manual_payment_instructions: string | null;
  min_trader_buy_rate: string | number | null;
  max_trader_buy_rate: string | number | null;
  min_trader_sell_rate: string | number | null;
  max_trader_sell_rate: string | number | null;
  max_spread: string | number | null;
  min_order_qty: string | number | null;
  max_order_qty: string | number | null;
  updated_at: string;
}

export interface TrcTraderProfile {
  id: string;
  user_id: string;
  legal_name: string;
  username: string;
  nationality: string;
  country_of_operation: string;
  address: string | null;
  contact_json: Record<string, unknown>;
  trading_experience: string | null;
  payment_methods: unknown;
  settlement_json: Record<string, unknown>;
  status: TrcTraderStatus;
  rejection_reason: string | null;
  reviewed_by: string | null;
  reviewed_at: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface TrcCoinTreasuryPermission {
  id: string;
  grantee_user_id: string;
  can_transfer: boolean;
  can_view_treasury: boolean;
  can_view_history: boolean;
  max_transaction_amount: string | number | null;
  daily_transfer_limit: string | number | null;
  approval_threshold: string | number | null;
  expires_at: string | null;
  active: boolean;
  revoked_at: string | null;
  granted_by: string;
  created_at: string;
}

export type TrcBuybackStatus =
  | "reserved"
  | "awaiting_bank_payment"
  | "paid"
  | "settled"
  | "cancelled"
  | "failed";

export interface TrcCoinBuybackOrder {
  id: string;
  trader_user_id: string;
  coin_qty: string | number;
  rate_snapshot: string | number;
  fiat_amount: string | number;
  status: TrcBuybackStatus;
  bank_payment_ref: string | null;
  reservation_txn_id: string | null;
  settlement_txn_id: string | null;
  idempotency_key: string;
  created_at: string;
  settled_at: string | null;
}

export interface TrcCoinPaymentEvent {
  id: string;
  provider: TrcPaymentProvider;
  provider_event_id: string | null;
  provider_reference: string | null;
  payload: Record<string, unknown>;
  processing_status: "received" | "processed" | "ignored" | "failed";
  purchase_order_id: string | null;
  error_message: string | null;
  created_at: string;
}
