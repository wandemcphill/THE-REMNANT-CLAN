import type { DailyTournamentState, TournamentEntry } from '../types';

const STORAGE_KEY = 'trc_dropzone_daily_tournament_v1';

/**
 * Returns a deterministic UTC YYYY-MM-DD key so every player worldwide gets the
 * exact same daily community coin-pusher board layout and drop coin sequence.
 */
export function getUtcDateKey(date: Date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Deterministic 32-bit FNV-1a hash mapping a UTC date key to a community board seed.
 */
export function computeDailyBoardSeed(dateKey: string): number {
  let hash = 2166136261 >>> 0;
  const input = `TRC-ARENA-DAILY-${dateKey}`;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash || 20261217;
}

function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Generates deterministic daily community benchmark entries for local demo mode.
 * Production builds should replace this with entries hydrated from TRC's backend leaderboard API.
 */
export function createDailyCommunitySeedLeaderboard(dateKey: string): TournamentEntry[] {
  const seed = computeDailyBoardSeed(`${dateKey}-LB`);
  const rand = createMulberry32(seed);
  const contenders = [
    { name: 'Kael Vance', initials: 'KV' },
    { name: 'Nadia Okafor', initials: 'NO' },
    { name: 'Tariq Mensah', initials: 'TM' },
    { name: 'Sora Takahashi', initials: 'ST' },
    { name: 'Elena Rostova', initials: 'ER' },
    { name: 'Devon Brooks', initials: 'DB' },
    { name: 'Maya Lin', initials: 'ML' },
  ];

  const baseTime = Date.parse(`${dateKey}T08:00:00Z`) || Date.now();
  const entries: TournamentEntry[] = contenders.map((c, idx) => {
    const score = Math.round(14 + rand() * 58 + (contenders.length - idx) * 5);
    const coinsCollected = Math.max(2, Math.round(score / 6.5 + rand() * 3));
    return {
      entryId: `seed-${dateKey}-${idx + 1}`,
      playerName: c.name,
      initials: c.initials,
      score,
      coinsCollected,
      dropsUsed: 6,
      dateKey,
      submittedAt: baseTime + idx * 1800000,
      isDemoSeed: true,
    };
  });

  return sortTournamentLeaderboard(entries);
}

export function sortTournamentLeaderboard(entries: TournamentEntry[]): TournamentEntry[] {
  return [...entries].sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    if (b.coinsCollected !== a.coinsCollected) return b.coinsCollected - a.coinsCollected;
    return a.submittedAt - b.submittedAt;
  });
}

export function loadDailyLeaderboard(dateKey: string): TournamentEntry[] {
  const seeded = createDailyCommunitySeedLeaderboard(dateKey);
  if (typeof window === 'undefined') return seeded;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return seeded;
    const parsed = JSON.parse(raw) as Record<string, TournamentEntry[]>;
    const savedForDay = Array.isArray(parsed[dateKey]) ? parsed[dateKey] : [];
    const merged = [...seeded];
    for (const entry of savedForDay) {
      if (!merged.some((m) => m.entryId === entry.entryId)) {
        merged.push(entry);
      }
    }
    return sortTournamentLeaderboard(merged);
  } catch {
    return seeded;
  }
}

export function saveDailyLeaderboardEntry(entry: TournamentEntry): TournamentEntry[] {
  const current = loadDailyLeaderboard(entry.dateKey);
  const updated = sortTournamentLeaderboard([
    ...current.filter((e) => e.entryId !== entry.entryId),
    entry,
  ]);

  if (typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      const parsed: Record<string, TournamentEntry[]> = raw ? JSON.parse(raw) : {};
      const userEntries = (parsed[entry.dateKey] ?? []).filter(
        (e) => e.entryId !== entry.entryId,
      );
      userEntries.push(entry);
      parsed[entry.dateKey] = userEntries.slice(-20);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
    } catch {
      // Ignore storage quota errors gracefully
    }
  }
  return updated;
}

export function createDailyTournamentState(
  dateKey: string = getUtcDateKey(),
  externalEntries?: TournamentEntry[],
): DailyTournamentState {
  const boardSeed = computeDailyBoardSeed(dateKey);
  const leaderboard = externalEntries
    ? sortTournamentLeaderboard(externalEntries)
    : loadDailyLeaderboard(dateKey);
  const bestScore = leaderboard
    .filter((e) => e.isCurrentUser)
    .reduce((max, e) => Math.max(max, e.score), 0);

  return {
    dateKey,
    tournamentCode: `TRC-${dateKey.replace(/-/g, '')}`,
    title: `Daily Seeded Open · ${dateKey}`,
    boardSeed,
    dropsTotal: 6,
    dropsUsed: 0,
    currentScore: 0,
    coinsCollected: 0,
    bestScore,
    isComplete: false,
    leaderboard,
  };
}
