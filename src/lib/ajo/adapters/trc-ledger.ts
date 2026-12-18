import { createServiceRoleClient } from "@/lib/automation-auth";
import { AjoDomainError } from "../errors";
import {
  assertAjoLiveFinancialsEnv,
  isAjoLiveFinancialsEnvEnabled,
} from "../config";
import { assertTransactionBalanced } from "../financial";
import type {
  AjoLedgerTransaction,
  DoubleEntryLeg,
  LedgerAccountType,
  WalletAccountSummary,
} from "../types";
import type {
  DoubleEntryExecutionRequest,
  DoubleEntryExecutionResult,
  ITrcCoinLedgerAdapter,
} from "./types";

const ESCROW_CODE = "platform:trc_coin:ajo_escrow";
const FEE_CODE = "platform:trc_coin:fee";

function mapAccountCode(
  accountId: string,
  accountType: LedgerAccountType
): string {
  if (accountType === "TRC_FEE_REVENUE") return FEE_CODE;
  if (
    accountType === "ROOM_RESERVATION_ESCROW" ||
    accountType === "ROOM_CYCLE_POOL" ||
    accountType === "RESCUE_SETTLEMENT_CLEARING"
  ) {
    return ESCROW_CODE;
  }
  if (accountId.startsWith("user:") && accountId.endsWith(":trc_coin")) {
    return accountId;
  }
  const uid = accountId.replace(/^wallet:/, "");
  return `user:${uid}:trc_coin`;
}

function mapTransactionReason(
  type: AjoLedgerTransaction["transactionType"]
): string {
  switch (type) {
    case "RESERVATION_HOLD":
      return "ajo_seat_reservation";
    case "RESERVATION_RELEASE":
      return "ajo_seat_release";
    case "SCHEDULED_CONTRIBUTION":
    case "ROOM_LOCK_CONFIRMATION":
      return "ajo_obligation_collection";
    case "PAYOUT_DISBURSEMENT":
    case "TRC_SERVICE_FEE":
      return "ajo_payout_release";
    case "RESCUE_SEAT_SETTLEMENT":
      return "ajo_rescue_settlement";
    case "AUTHORIZED_REFUND":
      return "ajo_rescue_refund";
    case "OPS_CORRECTION":
      return "ajo_default_recovery";
  }
}

/**
 * Production TRC Coin ledger adapter.
 *
 * Connects exclusively to the live TRC PostgreSQL ledger (`trc_coin_wallet_summary`,
 * `trc_ajo_post`, `trc_ajo_ledger_refs`, and `trc_coin_transactions`). Fails closed
 * if service credentials are absent or if `TRC_AJO_REAL_VALUE !== "1"`.
 */
export class TrcProductionLedgerAdapter implements ITrcCoinLedgerAdapter {
  readonly mode = "production_trc" as const;

  private requireDb() {
    const db = createServiceRoleClient();
    if (!db) {
      throw new AjoDomainError(
        "LEDGER_UNAVAILABLE",
        "TRC Coin ledger service credentials are not configured.",
        503
      );
    }
    return db;
  }

  async getWalletSummary(userId: string): Promise<WalletAccountSummary> {
    const db = this.requireDb();
    const { data, error } = await db.rpc("trc_coin_wallet_summary", {
      p_user_id: userId,
    });
    if (error || !data) {
      throw new AjoDomainError(
        "WALLET_READ_FAILED",
        error?.message || "Unable to read TRC Coin wallet summary.",
        503
      );
    }
    const summary = data as {
      available?: number | string;
      escrow_locked?: number | string;
    };
    const { data: settingsRow } = await db
      .from("trc_ajo_settings")
      .select("live_financials_enabled")
      .eq("id", 1)
      .maybeSingle();

    const dbLive = Boolean(
      (settingsRow as { live_financials_enabled?: boolean } | null)
        ?.live_financials_enabled
    );
    const liveFinancialsEnabled = isAjoLiveFinancialsEnvEnabled() && dbLive;

    return {
      userId,
      availableCoins: Number(summary.available ?? 0),
      reservedCoins: Number(summary.escrow_locked ?? 0),
      liveFinancialsEnabled,
      adapterMode: "production_trc",
      valuationNotice: liveFinancialsEnabled
        ? "Authoritative TRC Ordinary wallet balance. Ajo holds settle directly in TRC Coin."
        : "Authoritative TRC Ordinary wallet balance (live Ajo coin execution disabled pending sign-off).",
    };
  }

  async checkAvailableBalance(
    userId: string,
    requiredCoins: number
  ): Promise<boolean> {
    if (requiredCoins < 0) return false;
    const summary = await this.getWalletSummary(userId);
    return summary.availableCoins >= requiredCoins;
  }

  async executeDoubleEntry(
    request: DoubleEntryExecutionRequest
  ): Promise<DoubleEntryExecutionResult> {
    assertAjoLiveFinancialsEnv();
    assertTransactionBalanced(request.entries);
    const db = this.requireDb();

    const { data: settingsRow } = await db
      .from("trc_ajo_settings")
      .select("enabled, live_financials_enabled")
      .eq("id", 1)
      .maybeSingle();

    const settings = settingsRow as {
      enabled?: boolean;
      live_financials_enabled?: boolean;
    } | null;

    if (!settings?.enabled || !settings?.live_financials_enabled) {
      return {
        success: false,
        idempotentReplay: false,
        transaction: null,
        errorCode: "AJO_REAL_VALUE_DISABLED",
        errorMessage:
          "Live Ajo ledger execution is disabled in trc_ajo_settings pending final sign-off.",
      };
    }

    const reason = mapTransactionReason(request.transactionType);
    const postings = request.entries.map((leg) => ({
      account_code: mapAccountCode(leg.accountId, leg.accountType),
      amount: leg.direction === "CREDIT" ? leg.amountCoins : -leg.amountCoins,
      reason,
    }));

    const { data, error } = await db.rpc("trc_ajo_post", {
      p_payload: {
        reference: `AJO-${request.idempotencyKey}`,
        idempotency_key: `ajo:${request.idempotencyKey}`,
        actor_user_id: request.actorUserId ?? null,
        counterparty_user_id: request.counterpartyUserId ?? null,
        reason,
        source_tag: "ajo",
        metadata: {
          room_id: request.roomId,
          cycle_number: request.cycleNumber,
          ...(request.metadata ?? {}),
        },
        postings,
      },
    });

    if (error || !data) {
      return {
        success: false,
        idempotentReplay: false,
        transaction: null,
        errorCode: error?.message?.includes("insufficient")
          ? "INSUFFICIENT_FUNDS"
          : "LEDGER_POST_FAILED",
        errorMessage: error?.message || "Ledger posting failed.",
      };
    }

    const result = data as {
      transaction_id: string;
      replayed?: boolean;
    };

    return {
      success: true,
      idempotentReplay: Boolean(result.replayed),
      ledgerTxnId: result.transaction_id,
      transaction: {
        id: result.transaction_id,
        idempotencyKey: request.idempotencyKey,
        roomId: request.roomId,
        cycleNumber: request.cycleNumber,
        transactionType: request.transactionType,
        description: request.description,
        entries: request.entries,
        createdAt: new Date().toISOString(),
        adapterSource: "TRC_PRODUCTION_LEDGER",
      },
    };
  }

  async listTransactions(filter?: {
    roomId?: string;
    userId?: string;
  }): Promise<AjoLedgerTransaction[]> {
    const db = this.requireDb();
    let q = db
      .from("ajo_ledger_entries")
      .select("*")
      .order("created_at", { ascending: false })
      .limit(200);

    if (filter?.roomId) q = q.eq("room_id", filter.roomId);
    if (filter?.userId) q = q.eq("user_id", filter.userId);

    const { data, error } = await q;
    if (error || !data) return [];

    const byRef = new Map<string, AjoLedgerTransaction>();
    for (const row of data as Array<{
      transaction_ref: string;
      trc_ledger_txn_id: string | null;
      account_code: string;
      account_scope: "USER" | "ROOM_ESCROW" | "PLATFORM_FEE" | "RESCUE_SETTLEMENT";
      direction: "DEBIT" | "CREDIT";
      amount_trc: number | string;
      description: string;
      room_id: string | null;
      cycle_number: number | null;
      created_at: string;
    }>) {
      const accountType: LedgerAccountType =
        row.account_scope === "PLATFORM_FEE"
          ? "TRC_FEE_REVENUE"
          : row.account_scope === "RESCUE_SETTLEMENT"
            ? "RESCUE_SETTLEMENT_CLEARING"
            : row.account_scope === "ROOM_ESCROW"
              ? "ROOM_CYCLE_POOL"
              : "USER_WALLET";

      const leg: DoubleEntryLeg = {
        accountId: row.account_code,
        accountType,
        direction: row.direction,
        amountCoins: Number(row.amount_trc),
      };

      const existing = byRef.get(row.transaction_ref);
      if (existing) {
        existing.entries.push(leg);
      } else {
        byRef.set(row.transaction_ref, {
          id: row.trc_ledger_txn_id || row.transaction_ref,
          idempotencyKey: row.transaction_ref,
          roomId: row.room_id,
          cycleNumber: row.cycle_number,
          transactionType:
            row.account_scope === "PLATFORM_FEE"
              ? "TRC_SERVICE_FEE"
              : "SCHEDULED_CONTRIBUTION",
          description: row.description,
          entries: [leg],
          createdAt: row.created_at,
          adapterSource: "TRC_PRODUCTION_LEDGER",
        });
      }
    }
    return [...byRef.values()];
  }
}
