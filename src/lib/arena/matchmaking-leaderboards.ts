import { createHash } from "node:crypto";

export type MatchmakingQueueMode =
  | "duel_1v1"
  | "three_player"
  | "chase_2p"
  | "chase_3p"
  | "chase_4p";

export function requiredPlayersForQueueMode(mode: MatchmakingQueueMode): number {
  if (mode === "chase_4p") return 4;
  if (mode === "three_player" || mode === "chase_3p") return 3;
  return 2;
}

export interface QueueTicket {
  userId: string;
  rating: number;
  mode: MatchmakingQueueMode;
  collectionId: string;
  enqueuedAtMs: number;
}

export interface MatchedGroup {
  matchKey: string;
  mode: MatchmakingQueueMode;
  collectionId: string;
  participantIds: string[];
  averageRating: number;
}

const BASE_RATING_SPREAD = 150;
const SPREAD_STEP_PER_5S = 50;
const MAX_BOUNDED_SPREAD = 800;
const UNRESTRICTED_WAIT_MS = 30_000;

function allowedRatingSpread(waitedMs: number): number {
  const safeWait = Math.max(0, waitedMs);
  if (safeWait >= UNRESTRICTED_WAIT_MS) return Number.POSITIVE_INFINITY;
  const steps = Math.floor(safeWait / 5_000);
  return Math.min(MAX_BOUNDED_SPREAD, BASE_RATING_SPREAD + steps * SPREAD_STEP_PER_5S);
}

/**
 * Deterministic server-authoritative matchmaking queue for Global 1v1 (`duel_1v1`)
 * and Three-Player (`three_player`) Quiz Arena matches (Section 6.A).
 */
export class MatchmakingQueue {
  private readonly tickets = new Map<string, QueueTicket>();

  enqueue(ticket: QueueTicket): void {
    if (!ticket.userId.trim()) {
      throw new Error("userId is required");
    }
    if (!Number.isFinite(ticket.rating) || ticket.rating < 0) {
      throw new Error("rating must be a non-negative finite number");
    }
    if (this.tickets.has(ticket.userId)) {
      throw new Error(`User ${ticket.userId} is already queued`);
    }
    this.tickets.set(ticket.userId, {
      ...ticket,
      collectionId: ticket.collectionId.trim() || "global",
    });
  }

  dequeue(userId: string): boolean {
    return this.tickets.delete(userId);
  }

  size(): number {
    return this.tickets.size;
  }

  matchReadyGroups(nowMs: number): MatchedGroup[] {
    const ordered = Array.from(this.tickets.values()).sort(
      (a, b) => a.enqueuedAtMs - b.enqueuedAtMs || a.userId.localeCompare(b.userId)
    );
    const consumed = new Set<string>();
    const matches: MatchedGroup[] = [];

    for (let i = 0; i < ordered.length; i += 1) {
      const anchor = ordered[i];
      if (consumed.has(anchor.userId)) continue;

      const requiredPlayers = requiredPlayersForQueueMode(anchor.mode);
      const anchorSpread = allowedRatingSpread(nowMs - anchor.enqueuedAtMs);
      const group: QueueTicket[] = [anchor];

      for (let j = i + 1; j < ordered.length && group.length < requiredPlayers; j += 1) {
        const candidate = ordered[j];
        if (consumed.has(candidate.userId)) continue;
        if (candidate.mode !== anchor.mode) continue;
        if (candidate.collectionId !== anchor.collectionId) continue;

        const candidateSpread = allowedRatingSpread(nowMs - candidate.enqueuedAtMs);
        const effectiveSpread = Math.max(anchorSpread, candidateSpread);
        if (Math.abs(candidate.rating - anchor.rating) <= effectiveSpread) {
          group.push(candidate);
        }
      }

      if (group.length === requiredPlayers) {
        for (const member of group) {
          consumed.add(member.userId);
          this.tickets.delete(member.userId);
        }
        const participantIds = group.map((m) => m.userId);
        const avg = Math.round(
          group.reduce((sum, m) => sum + m.rating, 0) / group.length
        );
        const digest = createHash("sha256")
          .update(`${anchor.mode}:${anchor.collectionId}:${nowMs}:${participantIds.join(",")}`)
          .digest("hex")
          .slice(0, 12);
        matches.push({
          matchKey: `mm-${digest}`,
          mode: anchor.mode,
          collectionId: anchor.collectionId,
          participantIds,
          averageRating: avg,
        });
      }
    }

    return matches;
  }
}

const INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function deriveInviteCode(seed: string, attempt = 0): string {
  const hash = createHash("sha256").update(`${seed}:${attempt}`).digest();
  let code = "";
  for (let i = 0; i < 6; i += 1) {
    code += INVITE_ALPHABET[hash[i] % INVITE_ALPHABET.length];
  }
  return code;
}

export interface PrivateRoomRecord {
  roomId: string;
  code: string;
  hostUserId: string;
  collectionId: string;
  maxPlayers: number;
  participantIds: string[];
  status: "waiting" | "locked";
  createdAtMs: number;
}

/**
 * Friends & Private Room Registry generating unambiguous 6-character invite codes.
 */
export class PrivateRoomRegistry {
  private readonly byCode = new Map<string, PrivateRoomRecord>();

  createRoom(input: {
    roomId: string;
    hostUserId: string;
    collectionId?: string;
    maxPlayers?: number;
    inviteSeed: string;
    createdAtMs: number;
  }): PrivateRoomRecord {
    const maxPlayers = input.maxPlayers ?? 4;
    if (!Number.isInteger(maxPlayers) || maxPlayers < 2 || maxPlayers > 8) {
      throw new Error("maxPlayers must be an integer from 2 to 8");
    }
    let attempt = 0;
    let code = deriveInviteCode(input.inviteSeed, attempt);
    while (this.byCode.has(code)) {
      attempt += 1;
      code = deriveInviteCode(input.inviteSeed, attempt);
    }

    const record: PrivateRoomRecord = {
      roomId: input.roomId,
      code,
      hostUserId: input.hostUserId,
      collectionId: input.collectionId?.trim() || "global",
      maxPlayers,
      participantIds: [input.hostUserId],
      status: "waiting",
      createdAtMs: input.createdAtMs,
    };
    this.byCode.set(code, record);
    return { ...record, participantIds: [...record.participantIds] };
  }

  joinByCode(codeInput: string, userId: string): PrivateRoomRecord {
    const code = codeInput.trim().toUpperCase();
    const room = this.byCode.get(code);
    if (!room) {
      throw new Error("Private room invite code not found");
    }
    if (room.status !== "waiting") {
      throw new Error("Private room is already locked");
    }
    if (!room.participantIds.includes(userId)) {
      if (room.participantIds.length >= room.maxPlayers) {
        throw new Error("Private room is full");
      }
      room.participantIds.push(userId);
    }
    return { ...room, participantIds: [...room.participantIds] };
  }

  lockRoomForStart(codeInput: string, actorUserId: string): PrivateRoomRecord {
    const code = codeInput.trim().toUpperCase();
    const room = this.byCode.get(code);
    if (!room) {
      throw new Error("Private room invite code not found");
    }
    if (room.hostUserId !== actorUserId) {
      throw new Error("Only the room host can start the private match");
    }
    if (room.participantIds.length < 2) {
      throw new Error("At least 2 players are required to start a private room");
    }
    room.status = "locked";
    return { ...room, participantIds: [...room.participantIds] };
  }
}

export interface MatchScoreSample {
  userId: string;
  countryCode?: string | null;
  categories: readonly string[];
  points: number;
  correctAnswers: number;
  totalQuestions: number;
  totalResponseMs: number;
  completedAtMs: number;
}

export type LeaderboardScopeFilter =
  | { scope: "global" }
  | { scope: "national"; countryCode: string }
  | { scope: "friends"; viewerUserId: string; friendUserIds: readonly string[] }
  | { scope: "category"; categoryKey: string };

export type LeaderboardPeriod = "all_time" | "daily" | "weekly";

export interface LeaderboardRow {
  rank: number;
  userId: string;
  countryCode: string | null;
  totalPoints: number;
  matchesPlayed: number;
  accuracyRatio: number;
  avgResponseMs: number;
}

function getWindowStartMs(period: LeaderboardPeriod, referenceNowMs: number): number {
  if (period === "all_time") return 0;
  const d = new Date(referenceNowMs);
  const startOfUtcDay = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
  if (period === "daily") return startOfUtcDay;
  // ISO week (Monday 00:00 UTC)
  const day = d.getUTCDay();
  const diffToMonday = day === 0 ? 6 : day - 1;
  return startOfUtcDay - diffToMonday * 86_400_000;
}

/**
 * Multi-scope deterministic leaderboard engine supporting Global, National, Friends,
 * and Category leaderboards across All-Time, Daily Challenge, and Weekly Challenge windows.
 */
export function computeArenaLeaderboard(input: {
  samples: readonly MatchScoreSample[];
  filter: LeaderboardScopeFilter;
  period?: LeaderboardPeriod;
  referenceNowMs?: number;
  limit?: number;
}): LeaderboardRow[] {
  const period = input.period ?? "all_time";
  const minTimeMs = getWindowStartMs(period, input.referenceNowMs ?? Date.now());
  const friendSet =
    input.filter.scope === "friends"
      ? new Set([input.filter.viewerUserId, ...input.filter.friendUserIds])
      : null;
  const targetCountry =
    input.filter.scope === "national"
      ? input.filter.countryCode.trim().toUpperCase()
      : null;
  const targetCategory =
    input.filter.scope === "category"
      ? input.filter.categoryKey.trim().toLowerCase()
      : null;

  const acc = new Map<
    string,
    {
      countryCode: string | null;
      points: number;
      matches: number;
      correct: number;
      questions: number;
      responseMs: number;
    }
  >();

  for (const s of input.samples) {
    if (s.completedAtMs < minTimeMs) continue;
    if (friendSet && !friendSet.has(s.userId)) continue;
    if (targetCountry && (s.countryCode ?? "").trim().toUpperCase() !== targetCountry) {
      continue;
    }
    if (
      targetCategory &&
      !s.categories.some((c) => c.trim().toLowerCase() === targetCategory)
    ) {
      continue;
    }

    const cur = acc.get(s.userId) ?? {
      countryCode: s.countryCode ? s.countryCode.trim().toUpperCase() : null,
      points: 0,
      matches: 0,
      correct: 0,
      questions: 0,
      responseMs: 0,
    };
    cur.points += s.points;
    cur.matches += 1;
    cur.correct += Math.max(0, s.correctAnswers);
    cur.questions += Math.max(0, s.totalQuestions);
    cur.responseMs += Math.max(0, s.totalResponseMs);
    if (!cur.countryCode && s.countryCode) {
      cur.countryCode = s.countryCode.trim().toUpperCase();
    }
    acc.set(s.userId, cur);
  }

  const rows = Array.from(acc.entries()).map(([userId, v]) => ({
    rank: 0,
    userId,
    countryCode: v.countryCode,
    totalPoints: v.points,
    matchesPlayed: v.matches,
    accuracyRatio: v.questions > 0 ? v.correct / v.questions : 0,
    avgResponseMs: v.questions > 0 ? Math.round(v.responseMs / v.questions) : 0,
  }));

  rows.sort((a, b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    if (Math.abs(b.accuracyRatio - a.accuracyRatio) > 1e-9) {
      return b.accuracyRatio - a.accuracyRatio;
    }
    if (a.avgResponseMs !== b.avgResponseMs) return a.avgResponseMs - b.avgResponseMs;
    return a.userId.localeCompare(b.userId);
  });

  const maxRows = Math.max(1, input.limit ?? 100);
  return rows.slice(0, maxRows).map((row, idx) => ({
    ...row,
    rank: idx + 1,
  }));
}
