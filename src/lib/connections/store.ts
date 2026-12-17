/**
 * ConnectionsStore: the only persistence seam. Two implementations:
 *   - supabase-store.ts  (service-role client; production)
 *   - memory-store.ts    (tests / rehearsal; mirrors the SQL constraints and RPC semantics)
 * Services never touch Supabase directly, so every rule is exercised by the same tests in both worlds.
 */
import type * as T from "./types";

export interface TableRows {
  settings: T.SettingsRow;
  accounts: AccountRow;
  profiles: T.ProfileRow;
  dobs: T.DobRow;
  sensitive: T.SensitiveRow;
  contacts: T.ContactRow;
  geoPlaces: T.GeoPlaceRow;
  questions: T.QuestionRow;
  answers: T.AnswerRow;
  media: T.MediaRow;
  photoPermissions: T.PhotoPermissionRow;
  verifications: T.VerificationRow;
  webhookEvents: T.WebhookEventRow;
  savedSearches: T.SavedSearchRow;
  audit: T.AuditRow;
  reactions: T.ReactionRow;
  savedProfiles: T.SavedProfileRow;
  profileViews: T.ProfileViewRow;
  matches: T.MatchRow;
  chatWhatsapp: T.ChatWhatsappRow;
  chatChallenges: T.ChatChallengeRow;
  requests: T.RequestRow;
  interests: T.InterestRow;
  introductions: T.IntroductionRow;
  waliLinks: T.WaliLinkRow;
  waliAudit: T.WaliAuditRow;
  activities: T.ActivityRow;
  activityRsvps: T.ActivityRsvpRow;
  reports: T.ReportRow;
  rateEvents: T.RateEventRow;
  blocks: T.BlockRow;
  products: T.ProductRow;
  entitlements: T.EntitlementRow;
  purchases: T.PurchaseRow;
  blueprints: T.BlueprintRow;
  blueprintCandidates: T.BlueprintCandidateRow;
  deliveries: T.DeliveryRow;
  jobs: T.JobRow;
}
export type TableName = keyof TableRows;

/** Read-only view of the EXISTING TRC account (public.profiles). Connections never writes it. */
export interface AccountRow { id: string; username: string; role: string; avatarUrl?: string | null }

export interface Cond {
  in?: readonly unknown[];
  ne?: unknown;
  lt?: unknown; lte?: unknown; gt?: unknown; gte?: unknown;
  isNull?: boolean;
  /** array column: any element in common */
  overlaps?: readonly string[];
  /** array column: contains all */
  contains?: readonly string[];
}
export type Where<R> = { [K in keyof R]?: R[K] | null | Cond };

export interface SelectOptions<R> {
  order?: [keyof R & string, "asc" | "desc"];
  limit?: number;
  offset?: number;
}

export class StoreConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "StoreConflictError";
  }
}

export interface CoinPostInput {
  reference: string;
  idempotency_key: string;
  actor_user_id: string;
  reason: "connections_purchase" | "connections_refund";
  metadata?: Record<string, unknown>;
  postings: Array<{ account_code: string; amount: number; reason: string }>;
}
export interface CoinPostResult { transaction_id: string; replayed?: boolean }

export interface ReactionResult { matched: boolean; matchId: string | null }
export interface DecisionResult { status: string; matchId: string | null; idempotent: boolean }

export interface ConnectionsStore {
  select<N extends TableName>(table: N, where?: Where<TableRows[N]>, opts?: SelectOptions<TableRows[N]>): Promise<TableRows[N][]>;
  one<N extends TableName>(table: N, where: Where<TableRows[N]>): Promise<TableRows[N] | null>;
  count<N extends TableName>(table: N, where?: Where<TableRows[N]>): Promise<number>;
  /** Throws StoreConflictError on a unique violation. Defaults (id, createdAt…) are filled by the store. */
  insert<N extends TableName>(table: N, row: Partial<TableRows[N]>): Promise<TableRows[N]>;
  /** Compare-and-set friendly: returns the rows that matched `where` and were updated (empty = lost the race). */
  update<N extends TableName>(table: N, where: Where<TableRows[N]>, patch: Partial<TableRows[N]>): Promise<TableRows[N][]>;
  upsert<N extends TableName>(table: N, row: Partial<TableRows[N]>, conflict: (keyof TableRows[N] & string)[]): Promise<TableRows[N]>;
  remove<N extends TableName>(table: N, where: Where<TableRows[N]>): Promise<number>;

  // ---- transactional operations (SQL RPCs in production)
  recordReaction(actor: string, target: string, pillar: T.Pillar, kind: "like" | "pass"): Promise<ReactionResult>;
  decideInterest(interestId: string, ownerId: string, decision: "accepted" | "declined" | "saved_for_later"): Promise<DecisionResult>;
  respondIntroduction(introId: string, userId: string, accept: boolean): Promise<DecisionResult>;
  ensureMatch(a: string, b: string, pillar: T.Pillar, origin: T.OriginType, ref: string | null): Promise<string>;
  /** Opens/returns the single DM thread for a pair. Requires an active match; throws when blocked. */
  openThread(a: string, b: string): Promise<string>;
  postThreadMessage(threadId: string, senderId: string, body: string, metadata: Record<string, unknown>, kind?: "text" | "sticker" | "system", stickerId?: string | null): Promise<string>;
  listThreadMessages(threadId: string, limit: number, beforeMs?: number): Promise<ThreadMessage[]>;
  /** Inserts a platform block and cascades (unmatch, revoke reveals, cancel pending) exactly like the DB trigger. */
  blockUser(blocker: string, blocked: string, reason: string | null): Promise<void>;
  claimJobs(limit: number): Promise<T.JobRow[]>;
  readonly poster: CoinPoster | null;
}

export interface ThreadMessage {
  id: string; senderId: string; body: string; kind: string; metadata: Record<string, unknown>; stickerId: string | null; createdAt: number;
}

export interface CoinPoster {
  post(input: CoinPostInput): Promise<CoinPostResult>;
}

export const nowMs = () => Date.now();
