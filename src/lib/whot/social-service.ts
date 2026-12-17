/**
 * Table talk for Whot matches: quick chat, emoji and sticker reactions. Purely cosmetic. Nothing here is ever fed to
 * the game engine, and gifts themselves go through the existing TRC gift wallet (`/api/gifts/simple`), not through here.
 *
 * Channel split (enforced on the server): seated players use `player`; everyone else uses `spectator`. Spectators can
 * neither read nor write the player channel, so nobody can coach a hand from outside the table.
 */
import { randomUUID } from "node:crypto";
import { isSuspended } from "./settings";
import { fail, ok, type MatchRow, type ServiceResult, type SocialEventRow, type WhotStore } from "./types";

export const MAX_CHAT_LENGTH = 140;
const WINDOW_MS = 10_000;
const MAX_PER_WINDOW = 5;
const MAX_REPORTS_PER_MATCH = 1;

/** Closed sets: reactions are validated against these ids, never free text. */
export const EMOJI_IDS = ["gg", "wow", "laugh", "fire", "clap", "cry", "think", "love", "shock", "salute"] as const;
export const STICKER_IDS = ["whot_called", "last_card", "pick_two", "pick_three", "general_market", "nice_play", "oya_play", "chai", "better_luck", "champion"] as const;

const LINK_RE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|ng|net|org|io|me|co|xyz|gg|ly)\b)/i;
const CONTACT_RE = /(\+?\d[\d\s-]{8,}\d)|(@[a-z0-9_]{3,}\s*(gmail|yahoo))/i;
/** Deliberately small and obvious; the real control is report/mute plus staff suspension. */
const BLOCKED_WORDS = ["fuck", "shit", "bitch", "asshole", "nigga", "cunt"];

export function sanitizeChat(raw: unknown): ServiceResult<{ body: string }> {
  if (typeof raw !== "string") return fail(400, "EMPTY", "Message cannot be empty");
  const cleaned = raw
    .normalize("NFKC")
    .replace(/[\u0000-\u001f\u007f\u200b-\u200f\u202a-\u202e\u2066-\u2069]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return fail(400, "EMPTY", "Message cannot be empty");
  if (cleaned.length > MAX_CHAT_LENGTH) return fail(400, "TOO_LONG", `Keep it under ${MAX_CHAT_LENGTH} characters`);
  if (LINK_RE.test(cleaned) || CONTACT_RE.test(cleaned)) return fail(400, "BLOCKED", "Links and contact details are not allowed at the table");
  const squashed = cleaned.toLowerCase().replace(/[^a-z]/g, "");
  if (BLOCKED_WORDS.some((w) => squashed.includes(w))) return fail(400, "BLOCKED", "Please keep the table friendly");
  return ok({ body: cleaned });
}

export interface PublicSocialEvent {
  id: string;
  userId: string;
  displayName: string;
  channel: SocialEventRow["channel"];
  kind: SocialEventRow["kind"];
  body: string;
  targetUserId: string | null;
  createdAt: number;
}

export interface SocialDeps {
  store: WhotStore;
  nameOf: (userId: string) => Promise<string | null>;
  canSpectate?: (match: MatchRow, userId: string, ctx: { code?: string }) => Promise<boolean>;
  /** Realtime hint so other clients refetch; polling stays the guaranteed path. */
  notify?: (matchId: string) => void;
  now?: () => number;
}

export class WhotSocialService {
  private readonly hits = new Map<string, number[]>();
  constructor(private readonly deps: SocialDeps) {}

  private now() {
    return (this.deps.now ?? Date.now)();
  }

  /** `player` for seated players; `spectator` for permitted viewers; null otherwise. */
  async channelFor(matchId: string, userId: string, ctx: { code?: string } = {}): Promise<{ channel: SocialEventRow["channel"]; match: MatchRow } | null> {
    const match = await this.deps.store.one("matches", { id: matchId });
    if (!match) return null;
    const seat = await this.deps.store.one("matchPlayers", { matchId, userId });
    if (seat) return { channel: "player", match };
    if (!match.spectatorsAllowed) return null;
    if (this.deps.canSpectate && !(await this.deps.canSpectate(match, userId, ctx))) return null;
    return { channel: "spectator", match };
  }

  async post(
    userId: string,
    matchId: string,
    input: { kind: unknown; body: unknown; targetUserId?: unknown; clientEventId?: unknown; code?: string }
  ): Promise<ServiceResult<{ event: PublicSocialEvent; replayed: boolean }>> {
    const kind = input.kind;
    if (kind !== "chat" && kind !== "emoji" && kind !== "sticker") return fail(400, "BAD_KIND", "Unknown message type");
    const where = await this.channelFor(matchId, userId, { code: input.code });
    if (!where) return fail(404, "MATCH_NOT_FOUND", "Match not found");
    if (where.match.status === "cancelled" || where.match.status === "abandoned") return fail(409, "MATCH_CLOSED", "This match is closed");
    const clientEventId = typeof input.clientEventId === "string" && /^[A-Za-z0-9_\-:.]{8,64}$/.test(input.clientEventId) ? input.clientEventId : null;
    if (clientEventId) {
      const prior = await this.deps.store.one("socialEvents", { matchId, userId, clientEventId });
      if (prior) return ok({ event: await this.toPublic(prior), replayed: true });
    }
    if (await isSuspended(this.deps.store, userId, this.now())) return fail(403, "SUSPENDED", "Your table talk is switched off");

    let body: string;
    if (kind === "chat") {
      const clean = sanitizeChat(input.body);
      if (!clean.ok) return clean;
      body = clean.body;
    } else {
      const allowed: readonly string[] = kind === "emoji" ? EMOJI_IDS : STICKER_IDS;
      if (typeof input.body !== "string" || !allowed.includes(input.body)) return fail(400, "BAD_REACTION", "Unknown reaction");
      body = input.body;
    }

    let target: string | null = null;
    if (typeof input.targetUserId === "string" && input.targetUserId) {
      const seat = await this.deps.store.one("matchPlayers", { matchId, userId: input.targetUserId });
      if (!seat) return fail(400, "BAD_TARGET", "That player is not at this table");
      target = input.targetUserId;
    }

    const now = this.now();
    const key = `${matchId}:${userId}`;
    const recent = (this.hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
    if (recent.length >= MAX_PER_WINDOW) return fail(429, "RATE_LIMITED", "Slow down a little");
    recent.push(now);
    this.hits.set(key, recent);
    if (this.hits.size > 5000) this.hits.delete(this.hits.keys().next().value as string);

    const row: SocialEventRow = {
      id: randomUUID(),
      matchId,
      userId,
      channel: where.channel,
      kind,
      body,
      targetUserId: target,
      clientEventId,
      createdAt: now,
    };
    try {
      await this.deps.store.insert("socialEvents", row);
    } catch {
      if (clientEventId) {
        const prior = await this.deps.store.one("socialEvents", { matchId, userId, clientEventId });
        if (prior) return ok({ event: await this.toPublic(prior), replayed: true });
      }
      return fail(500, "STORE_FAILED", "Could not send that");
    }
    this.deps.notify?.(matchId);
    return ok({ event: await this.toPublic(row), replayed: false });
  }

  async list(userId: string, matchId: string, opts: { since?: number; code?: string } = {}): Promise<ServiceResult<{ channel: SocialEventRow["channel"]; events: PublicSocialEvent[] }>> {
    const where = await this.channelFor(matchId, userId, { code: opts.code });
    if (!where) return fail(404, "MATCH_NOT_FOUND", "Match not found");
    const rows = await this.deps.store.select("socialEvents", { matchId, channel: where.channel, createdAt: { gt: Math.max(0, opts.since ?? 0) } }, { order: ["createdAt", "asc"], limit: 100 });
    const events: PublicSocialEvent[] = [];
    for (const r of rows) events.push(await this.toPublic(r));
    return ok({ channel: where.channel, events });
  }

  /** Players may flag a match (collusion, harassment). Staff review it in the disputes queue; it never changes a result by itself. */
  async report(userId: string, matchId: string, reason: unknown): Promise<ServiceResult<{ id: string }>> {
    const where = await this.channelFor(matchId, userId);
    if (!where) return fail(404, "MATCH_NOT_FOUND", "Match not found");
    const text = typeof reason === "string" ? reason.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, 500) : "";
    if (text.length < 5) return fail(400, "REASON_REQUIRED", "Tell us briefly what went wrong");
    const mine = await this.deps.store.count("disputes", { matchId, raisedBy: userId });
    if (mine >= MAX_REPORTS_PER_MATCH) return fail(409, "ALREADY_REPORTED", "You have already reported this match");
    const row = { id: randomUUID(), matchId, raisedBy: userId, reason: text, status: "open" as const, resolvedBy: null, resolvedAt: null, createdAt: this.now() };
    await this.deps.store.insert("disputes", row);
    return ok({ id: row.id });
  }

  private async toPublic(r: SocialEventRow): Promise<PublicSocialEvent> {
    const name = (await this.deps.nameOf(r.userId)) ?? "Player";
    return { id: r.id, userId: r.userId, displayName: name.slice(0, 40), channel: r.channel, kind: r.kind, body: r.body, targetUserId: r.targetUserId, createdAt: r.createdAt };
  }
}
