/**
 * Dependency seam for every Connections service. Production wires real adapters (runtime.ts); tests wire the
 * in-memory store plus fakes. No service imports Supabase, fetch or process.env directly.
 */
import type { ConnectionsStore } from "../store";

export interface NotifyInput {
  recipientId: string;
  actorId?: string | null;
  kind: "connections";
  title: string;
  body: string;
  url?: string;
  contextType?: string;
  contextId?: string;
  payload?: Record<string, unknown>;
}
export interface Notifier { notify(input: NotifyInput): Promise<void> }

export interface MediaStorage {
  /** Private bucket. Originals are only ever readable through short-lived signed URLs. */
  put(key: string, bytes: Uint8Array, mime: string): Promise<void>;
  remove(keys: string[]): Promise<void>;
  sign(key: string, ttlSeconds: number): Promise<string>;
  get(key: string): Promise<Uint8Array>;
}

/** Server-side image derivatives (sharp in production). Never a browser/CSS effect. */
export interface ImageProcessor {
  derive(original: Uint8Array): Promise<{
    display: Uint8Array; blurred: Uint8Array; silhouette: Uint8Array; width: number; height: number;
  }>;
}

export interface DiditSession { sessionId: string; url: string }
export interface DiditDecision {
  sessionId: string;
  status: string;
  vendorData: string | null;
  decisionReason?: string | null;
}
export interface DiditProvider {
  configured(): boolean;
  createSession(input: { userId: string; callbackUrl: string }): Promise<DiditSession>;
  getDecision?(sessionId: string): Promise<DiditDecision | null>;
}

export interface ChallengeGame {
  gameType: string;
  category?: "games" | "quizzes";
  groupLabel?: string;
  label: string;
  description?: string;
  mainHubRoute?: string;
  accent?: string;
  assetImage?: string;
  entryType?: "free";
  modes: Array<{ id: string; label: string; maxPlayers: number }>;
}
export interface ChallengeGateway {
  games(): ChallengeGame[];
  create(input: { creatorId: string; targetUserId: string; gameType: string; mode: string; message: string; expiresHours: number }): Promise<{ id: string; token: string; path: string }>;
  cancel(challengeId: string): Promise<void>;
  /** Live state of the underlying platform challenge. */
  state(challengeId: string): Promise<{ status: string; arenaMatchId: string | null; redirectTo: string | null } | null>;
}

import type { AccountAgeStatus, RecordAgeAttestationResult } from "@/lib/age";

export interface StickerResolver {
  resolve(userId: string, stickerId: string): Promise<{ phrase: string; assetUrl: string | null; animatedUrl: string | null; packId: string | null; version: number | null } | null>;
}

export interface CentralAgeGateway {
  getStatus(userId: string): Promise<AccountAgeStatus>;
  recordAttestation(userId: string, dateOfBirth: string): Promise<RecordAgeAttestationResult>;
  syncAdultDobToConnections(userId: string): Promise<string | null>;
}

export interface Deps {
  stickers?: StickerResolver;
  ageGateway?: CentralAgeGateway;
  store: ConnectionsStore;
  notifier: Notifier;
  media?: MediaStorage;
  images?: ImageProcessor;
  didit?: DiditProvider;
  challenges?: ChallengeGateway;
  now: () => number;
  flags: { purchases: () => boolean };
}

export const DAY_MS = 86_400_000;
export const HOUR_MS = 3_600_000;
