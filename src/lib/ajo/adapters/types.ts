import type {
  AjoLedgerTransaction,
  AjoNotification,
  AjoRole,
  DoubleEntryLeg,
  NotificationCategory,
  NotificationPreferences,
  UserVerificationReference,
  WalletAccountSummary,
} from "../types";

export interface AuthenticatedAjoActor {
  userId: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
  clanRole: string;
  ajoRole: AjoRole;
  isVerifiedOnProfile: boolean;
}

export interface DoubleEntryExecutionRequest {
  idempotencyKey: string;
  roomId: string | null;
  cycleNumber: number | null;
  actorUserId?: string;
  counterpartyUserId?: string;
  transactionType: AjoLedgerTransaction["transactionType"];
  description: string;
  entries: DoubleEntryLeg[];
  metadata?: Record<string, unknown>;
}

export interface DoubleEntryExecutionResult {
  success: boolean;
  idempotentReplay: boolean;
  transaction: AjoLedgerTransaction | null;
  ledgerTxnId?: string;
  errorCode?: string;
  errorMessage?: string;
}

export interface ITrcCoinLedgerAdapter {
  readonly mode: "production_trc" | "isolated_test";
  getWalletSummary(userId: string): Promise<WalletAccountSummary>;
  checkAvailableBalance(userId: string, requiredCoins: number): Promise<boolean>;
  executeDoubleEntry(
    request: DoubleEntryExecutionRequest
  ): Promise<DoubleEntryExecutionResult>;
  listTransactions(filter?: {
    roomId?: string;
    userId?: string;
  }): Promise<AjoLedgerTransaction[]>;
}

export interface IIdentityVerificationAdapter {
  getVerificationStatus(userId: string): Promise<UserVerificationReference>;
  startDiditVerification(params: {
    userId: string;
    callbackUrl: string;
  }): Promise<{ sessionId: string; url: string }>;
  submitOpsAttestation(params: {
    targetUserId: string;
    actorOpsUserId: string;
    actorOpsRole: string;
    reason: string;
    status: "VERIFIED" | "REJECTED";
    source: "TRC_ADMIN" | "BVN_NIN_ATTESTED" | "AJO_LIVENESS";
    opaqueVaultRef?: string;
  }): Promise<UserVerificationReference>;
}

export interface INotificationAdapter {
  dispatch(params: {
    userId: string;
    actorUserId?: string | null;
    roomId: string | null;
    cycleNumber?: number | null;
    category: NotificationCategory;
    title: string;
    body: string;
    idempotencyKey?: string;
  }): Promise<AjoNotification | null>;
  listForUser(userId: string): Promise<AjoNotification[]>;
  markRead(userId: string, notificationId: string): Promise<void>;
  markAllRead(userId: string): Promise<void>;
  getPreferences(userId: string): Promise<NotificationPreferences>;
  updatePreferences(
    userId: string,
    patch: Partial<Omit<NotificationPreferences, "userId">>
  ): Promise<NotificationPreferences>;
}
