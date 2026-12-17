import { createServiceRoleClient } from "@/lib/automation-auth";
import type { RoomStore } from "./types";

/**
 * Property Tycoon chat. Two channels with a hard role split enforced here on the server
 * (and mirrored by RLS on trc_arena_chat_messages.channel):
 *   players    — seated players only; spectators can neither read nor write it
 *   spectators — non-players only; players can neither read nor write it
 * Gifts and reactions are cosmetic and use the existing gift/reaction systems; nothing in this
 * module (or those systems) is ever sent to the game engine.
 */

export type ChatChannel = "players" | "spectators";
export const CHAT_CHANNELS: ChatChannel[] = ["players", "spectators"];

export interface ChatSticker {
  id: string;
  phrase: string;
  assetUrl: string;
  animatedAssetUrl: string | null;
}

export interface ChatMessage {
  id: string;
  sticker?: ChatSticker | null;
  channel: ChatChannel;
  userId: string;
  displayName: string;
  body: string;
  createdAtMs: number;
}

export interface ChatStore {
  insert(matchId: string, msg: Omit<ChatMessage, "id" | "displayName">): Promise<ChatMessage>;
  list(matchId: string, channel: ChatChannel, sinceMs: number, limit: number): Promise<ChatMessage[]>;
  isBanned(matchId: string, userId: string, nowMs: number): Promise<boolean>;
}

type Failure = { ok: false; status: number; code: string; message: string };
const fail = (status: number, code: string, message: string): Failure => ({ ok: false, status, code, message });

const MAX_BODY = 500;

export function sanitizeChatBody(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  // strip control characters and collapse whitespace; reject empty
  const cleaned = raw.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
  if (cleaned.length < 1) return null;
  return cleaned.slice(0, MAX_BODY);
}

export class TycoonChatService {
  private readonly hits = new Map<string, number[]>();
  constructor(
    private readonly deps: {
      rooms: RoomStore;
      store: ChatStore;
      now?: () => number;
      /** user ids that are seated players of this match (authoritative, server-side). */
      isPlayer?: (matchId: string, userId: string) => Promise<boolean>;
      /** Applies the shared sticker rule (approved, published pack, free or owned). Absent = stickers disabled. */
      resolveSticker?: (userId: string, stickerId: unknown) => Promise<{ ok: true; sticker: ChatSticker } | { ok: false; status: number; message: string }>;
    }
  ) {}

  private now() {
    return (this.deps.now ?? Date.now)();
  }

  private async role(matchId: string, userId: string): Promise<"player" | "spectator" | null> {
    const room = await this.deps.rooms.getRoomByMatchId(matchId);
    if (!room) return null;
    const seat = await this.deps.rooms.getSeat(room.id, userId);
    if (seat && seat.leftAtMs === null) return "player";
    // Private/invite rooms cannot be watched (or chatted in) by strangers.
    if (room.visibility !== "public" && room.hostUserId !== userId && !room.invitedUserIds.includes(userId)) return null;
    return "spectator";
  }

  /** Channel a user may use. A player can only ever use `players`; anyone else only `spectators`. */
  async channelFor(matchId: string, userId: string): Promise<ChatChannel | null> {
    const r = await this.role(matchId, userId);
    if (!r) return null;
    return r === "player" ? "players" : "spectators";
  }

  async post(
    userId: string,
    matchId: string,
    input: { channel?: unknown; body: unknown; stickerId?: unknown }
  ): Promise<{ ok: true; message: ChatMessage } | Failure> {
    const allowed = await this.channelFor(matchId, userId);
    if (!allowed) return fail(404, "NOT_FOUND", "Match not found");
    const requested = input.channel === undefined ? allowed : input.channel;
    if (requested !== allowed) {
      return fail(403, "WRONG_CHANNEL", allowed === "players" ? "Players chat in the players channel only." : "Spectators chat in the spectators channel only.");
    }
    let sticker: ChatSticker | null = null;
    let body = sanitizeChatBody(input.body);
    if (input.stickerId !== undefined && input.stickerId !== null && input.stickerId !== "") {
      if (!this.deps.resolveSticker) return fail(400, "STICKERS_DISABLED", "Stickers are not available here.");
      const resolved = await this.deps.resolveSticker(userId, input.stickerId);
      if (!resolved.ok) return fail(resolved.status, "STICKER", resolved.message);
      sticker = resolved.sticker;
      body = body ?? sticker.phrase.slice(0, MAX_BODY);
    }
    if (!body) return fail(400, "EMPTY", "Message cannot be empty.");
    const nowMs = this.now();
    if (await this.deps.store.isBanned(matchId, userId, nowMs)) return fail(403, "BANNED", "You are muted in this match.");

    const key = `${matchId}:${userId}`;
    const recent = (this.hits.get(key) ?? []).filter((t) => nowMs - t < 10_000);
    if (recent.length >= 5) return fail(429, "RATE_LIMITED", "Slow down.");
    recent.push(nowMs);
    this.hits.set(key, recent);
    if (this.hits.size > 5000) this.hits.delete(this.hits.keys().next().value as string);

    const message = await this.deps.store.insert(matchId, { channel: allowed, userId, body, createdAtMs: nowMs, sticker });
    return { ok: true, message };
  }

  /** Reads only the caller's own channel. A requested other channel is refused, not silently remapped. */
  async read(
    userId: string | null,
    matchId: string,
    input: { channel?: unknown; sinceMs?: number }
  ): Promise<{ ok: true; channel: ChatChannel; messages: ChatMessage[] } | Failure> {
    if (!userId) return fail(401, "AUTH", "Sign in to read chat.");
    const allowed = await this.channelFor(matchId, userId);
    if (!allowed) return fail(404, "NOT_FOUND", "Match not found");
    if (input.channel !== undefined && input.channel !== allowed) {
      return fail(403, "WRONG_CHANNEL", "That channel is not available to you.");
    }
    const messages = await this.deps.store.list(matchId, allowed, Math.max(0, input.sinceMs ?? 0), 100);
    return { ok: true, channel: allowed, messages };
  }
}

export class InMemoryChatStore implements ChatStore {
  rows: (ChatMessage & { matchId: string })[] = [];
  bans = new Set<string>();
  private n = 0;
  async insert(matchId: string, msg: Omit<ChatMessage, "id" | "displayName">) {
    const full = { ...msg, id: `c${++this.n}`, displayName: `P-${msg.userId.slice(-2)}`, matchId };
    this.rows.push(full);
    return full;
  }
  async list(matchId: string, channel: ChatChannel, sinceMs: number, limit: number) {
    return this.rows.filter((r) => r.matchId === matchId && r.channel === channel && r.createdAtMs > sinceMs).slice(-limit);
  }
  async isBanned(matchId: string, userId: string) {
    return this.bans.has(`${matchId}:${userId}`);
  }
}

/** Production store over trc_arena_chat_messages (service role; the channel column is server-set). */
export function supabaseChatStore(): ChatStore {
  const db = () => {
    const c = createServiceRoleClient();
    if (!c) throw new Error("Supabase service-role configuration is missing for Property Tycoon chat.");
    return c;
  };
  return {
    async insert(matchId, msg) {
      const { data, error } = await db()
        .from("trc_arena_chat_messages")
        .insert({
          match_id: matchId,
          user_id: msg.userId,
          body: msg.body,
          channel: msg.channel,
          ...(msg.sticker ? { sticker_id: msg.sticker.id } : {}),
        })
        .select("id, created_at")
        .single();
      if (error) throw new Error(error.message);
      const { data: prof } = await db().from("profiles").select("display_name, username").eq("id", msg.userId).maybeSingle();
      const p = prof as { display_name?: string; username?: string } | null;
      return {
        ...msg,
        id: (data as { id: string }).id,
        displayName: p?.display_name || p?.username || "Player",
        createdAtMs: Date.parse((data as { created_at: string }).created_at),
      };
    },
    async list(mid, channel, sinceMs, limit) {
      const { data, error } = await db()
        .from("trc_arena_chat_messages")
        .select("id, user_id, body, channel, created_at, sticker:sticker_id(id, phrase, asset_url, animated_asset_url), profiles:user_id(display_name, username)")
        .eq("match_id", mid)
        .eq("channel", channel)
        .eq("is_deleted", false)
        .gt("created_at", new Date(sinceMs).toISOString())
        .order("created_at", { ascending: true })
        .limit(limit);
      if (error) throw new Error(error.message);
      return ((data ?? []) as unknown as {
        id: string; user_id: string; body: string; channel: ChatChannel; created_at: string;
        profiles: { display_name?: string; username?: string } | null;
        sticker?: { id: string; phrase: string; asset_url: string; animated_asset_url?: string | null } | null;
      }[]).map((r) => ({
        sticker: r.sticker
          ? { id: r.sticker.id, phrase: r.sticker.phrase, assetUrl: r.sticker.asset_url, animatedAssetUrl: r.sticker.animated_asset_url ?? null }
          : null,
        id: r.id,
        channel: r.channel,
        userId: r.user_id,
        displayName: r.profiles?.display_name || r.profiles?.username || "Player",
        body: r.body,
        createdAtMs: Date.parse(r.created_at),
      }));
    },
    async isBanned(mid, userId, nowMs) {
      const { data } = await db()
        .from("trc_arena_chat_bans")
        .select("expires_at")
        .eq("match_id", mid)
        .eq("user_id", userId);
      return ((data ?? []) as { expires_at: string | null }[]).some((b) => !b.expires_at || Date.parse(b.expires_at) > nowMs);
    },
  };
}

