/**
 * Timestamp-backed monotonic elapsed clock helper shared across all competitive modes
 * (Speed Challenge, Risk & Reward, and Elada Match — Ladder Match).
 * Never relies on repeated React render counts; pauses cleanly without losing precision.
 */
export interface MonotonicClockState {
  startedAtMs: number;
  accumulatedMs: number;
  running: boolean;
}

export function createMonotonicClock(nowMs: number): MonotonicClockState {
  return {
    startedAtMs: nowMs,
    accumulatedMs: 0,
    running: true,
  };
}

export function getClockElapsedMs(
  clock: MonotonicClockState,
  nowMs: number
): number {
  if (!clock.running) return Math.max(0, clock.accumulatedMs);
  return Math.max(0, clock.accumulatedMs + Math.max(0, nowMs - clock.startedAtMs));
}

export function pauseMonotonicClock(
  clock: MonotonicClockState,
  nowMs: number
): MonotonicClockState {
  if (!clock.running) return clock;
  return {
    startedAtMs: nowMs,
    accumulatedMs: getClockElapsedMs(clock, nowMs),
    running: false,
  };
}

export function resumeMonotonicClock(
  clock: MonotonicClockState,
  nowMs: number
): MonotonicClockState {
  if (clock.running) return clock;
  return {
    startedAtMs: nowMs,
    accumulatedMs: clock.accumulatedMs,
    running: true,
  };
}

export function formatStopwatchSeconds(elapsedMs: number): string {
  const sec = Math.max(0, elapsedMs) / 1000;
  return `${sec.toFixed(1)}s`;
}
