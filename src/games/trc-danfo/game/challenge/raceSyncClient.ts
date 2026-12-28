/**
 * TRC Danfo — Resilient Client-Side Race Sync Helper
 *
 * Provides:
 * - Monotonic `progressSeq`, `expectedProgressSeq` CAS guard, and deterministic `txId` per progress tick
 * - Bounded retry with exponential backoff and random jitter on transient network/5xx errors
 * - Verified server reconciliation (`GET /api/danfo/races?roomCode=...`) that checks the participant's
 *   committed `lastProgressSeq` / `lastTxId` / `finishedAtIso` BEFORE reporting reconciliation success
 * - Never weakens anti-teleport (422), non-host (403), or disconnect/CAS (409) server rejections
 */

import type { MultiplayerRaceRoom } from './multiplayerRaceService';

export type RaceNetworkStatus = 'online' | 'retrying' | 'reconciling' | 'offline';

export interface RaceProgressSubmission {
  roomId: string;
  roomCode: string;
  playerId?: string;
  distanceRemainingM: number;
  speedKmh: number;
  posX: number;
  posY: number;
  posZ: number;
  heading: number;
  progressSeq: number;
  expectedProgressSeq?: number;
  txId: string;
}

export interface RaceSyncResult {
  ok: boolean;
  httpStatus: number;
  room?: MultiplayerRaceRoom;
  reconciled?: boolean;
  attempts: number;
  error?: string;
}

export function computeBackoffDelayMs(attempt: number, baseMs = 250, rand = Math.random): number {
  const exp = baseMs * Math.pow(2, Math.max(0, attempt));
  const jitter = Math.floor(rand() * Math.min(200, exp * 0.5));
  return Math.min(4000, exp + jitter);
}

function isRetryableStatus(status: number): boolean {
  return status === 0 || status === 408 || status === 429 || status >= 500;
}

/**
 * Verifies whether a fetched server snapshot actually reflects the submitted progress
 * transaction (`txId`, `progressSeq`, or terminal finish). Prevents a stale GET snapshot
 * from falsely marking an uncommitted progress write as reconciled.
 */
export function didProgressCommitOnServer(
  room: MultiplayerRaceRoom,
  payload: Pick<RaceProgressSubmission, 'playerId' | 'progressSeq' | 'txId'>,
): boolean {
  const participant = payload.playerId
    ? room.participants.find((p) => p.playerId === payload.playerId)
    : undefined;

  if (!participant) {
    // If caller didn't supply playerId, match strictly by unique txId across non-AI participants
    if (payload.txId) {
      return room.participants.some((p) => !p.isSimulatedAi && p.lastTxId === payload.txId);
    }
    return false;
  }

  if (participant.finishedAtIso !== null) return true;
  if (payload.txId && participant.lastTxId === payload.txId) return true;
  if (
    payload.progressSeq > 0 &&
    typeof participant.lastProgressSeq === 'number' &&
    participant.lastProgressSeq >= payload.progressSeq
  ) {
    return true;
  }
  return false;
}

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...init, signal: ctrl.signal });
  } finally {
    clearTimeout(timer);
  }
}

export async function reconcileRaceRoom(
  roomCode: string,
  deps?: { fetchImpl?: typeof fetch; timeoutMs?: number },
): Promise<MultiplayerRaceRoom | null> {
  const fetchImpl = deps?.fetchImpl ?? fetch;
  const timeoutMs = deps?.timeoutMs ?? 8000;
  try {
    const res = await fetchWithTimeout(
      fetchImpl,
      `/api/danfo/races?roomCode=${encodeURIComponent(roomCode)}`,
      { method: 'GET' },
      timeoutMs,
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { room?: MultiplayerRaceRoom };
    return json.room ?? null;
  } catch {
    return null;
  }
}

/**
 * Submits an idempotent progress tick with bounded retries + exponential backoff + jitter.
 * On uncertain network failures (timeout, fetch error, 5xx), fetches authoritative server state
 * via GET `/api/danfo/races?roomCode=...` AND verifies that `txId` / `progressSeq` actually
 * committed before returning `ok: true, reconciled: true`.
 * If the snapshot is stale (write did not land), returns `ok: false, reconciled: false`
 * together with the fetched `room` so the caller can re-sync its sequence safely.
 */
export async function submitRaceProgressResilient(
  payload: RaceProgressSubmission,
  options?: {
    maxAttempts?: number;
    baseDelayMs?: number;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
    sleep?: (ms: number) => Promise<void>;
    onStatusChange?: (status: RaceNetworkStatus) => void;
  },
): Promise<RaceSyncResult> {
  const maxAttempts = options?.maxAttempts ?? 3;
  const baseDelayMs = options?.baseDelayMs ?? 250;
  const timeoutMs = options?.timeoutMs ?? 8000;
  const fetchImpl = options?.fetchImpl ?? fetch;
  const sleep = options?.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));

  let lastStatus = 0;
  let lastError = 'Network error';

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    if (attempt > 0) {
      options?.onStatusChange?.('retrying');
      await sleep(computeBackoffDelayMs(attempt - 1, baseDelayMs));
    }
    try {
      const res = await fetchWithTimeout(
        fetchImpl,
        '/api/danfo/races',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'progress',
            roomId: payload.roomId,
            distanceRemainingM: payload.distanceRemainingM,
            speedKmh: payload.speedKmh,
            posX: payload.posX,
            posY: payload.posY,
            posZ: payload.posZ,
            heading: payload.heading,
            progressSeq: payload.progressSeq,
            ...(payload.expectedProgressSeq !== undefined
              ? { expectedProgressSeq: payload.expectedProgressSeq }
              : {}),
            txId: payload.txId,
          }),
        },
        timeoutMs,
      );
      lastStatus = res.status;
      const json = (await res.json().catch(() => ({}))) as { room?: MultiplayerRaceRoom; error?: string };
      if (res.ok && json.room) {
        options?.onStatusChange?.('online');
        return { ok: true, httpStatus: res.status, room: json.room, attempts: attempt + 1 };
      }
      lastError = json.error || `HTTP ${res.status}`;
      if (!isRetryableStatus(res.status)) {
        // Deterministic rejection (400/403/409/422) — do NOT retry or weaken validation!
        options?.onStatusChange?.('online');
        return { ok: false, httpStatus: res.status, error: lastError, attempts: attempt + 1 };
      }
    } catch (err) {
      lastStatus = 0;
      lastError = err instanceof Error ? err.message : 'Network failure';
    }
  }

  // Uncertain network outcome after bounded retries -> fetch authoritative state and VERIFY commit!
  options?.onStatusChange?.('reconciling');
  const snapshot = await reconcileRaceRoom(payload.roomCode, { fetchImpl, timeoutMs });
  if (snapshot) {
    const committed = didProgressCommitOnServer(snapshot, payload);
    if (committed) {
      options?.onStatusChange?.('online');
      return { ok: true, httpStatus: 200, room: snapshot, reconciled: true, attempts: maxAttempts };
    }
    options?.onStatusChange?.('retrying');
    return {
      ok: false,
      httpStatus: lastStatus,
      room: snapshot,
      reconciled: false,
      attempts: maxAttempts,
      error: `Latest progress (seq ${payload.progressSeq}) was not yet confirmed on server.`,
    };
  }
  options?.onStatusChange?.('offline');
  return { ok: false, httpStatus: lastStatus, error: lastError, attempts: maxAttempts };
}
