/**
 * TRC Danfo — Resilient Client-Side Race Sync Helper
 *
 * Provides:
 * - Monotonic `progressSeq` and deterministic `txId` per progress tick (idempotency)
 * - Bounded retry with exponential backoff and random jitter on transient network/5xx errors
 * - Automatic server reconciliation (`GET /api/danfo/races?roomCode=...`) after uncertain outcomes
 * - Never weakens anti-teleport (422), non-host (403), or disconnect (409) server rejections
 */

import type { MultiplayerRaceRoom } from './multiplayerRaceService';

export type RaceNetworkStatus = 'online' | 'retrying' | 'reconciling' | 'offline';

export interface RaceProgressSubmission {
  roomId: string;
  roomCode: string;
  distanceRemainingM: number;
  speedKmh: number;
  posX: number;
  posY: number;
  posZ: number;
  heading: number;
  progressSeq: number;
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
 * On uncertain network failures (timeout, fetch error, 5xx), reconciles against server truth
 * via GET `/api/danfo/races?roomCode=...`. Never retries deterministic 4xx rejections (400/403/409/422).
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

  // Uncertain network outcome after bounded retries -> reconcile authoritative state from server!
  options?.onStatusChange?.('reconciling');
  const reconciled = await reconcileRaceRoom(payload.roomCode, { fetchImpl, timeoutMs });
  if (reconciled) {
    options?.onStatusChange?.('online');
    return { ok: true, httpStatus: 200, room: reconciled, reconciled: true, attempts: maxAttempts };
  }
  options?.onStatusChange?.('offline');
  return { ok: false, httpStatus: lastStatus, error: lastError, attempts: maxAttempts };
}
