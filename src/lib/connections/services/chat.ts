/**
 * Connections chat on top of the EXISTING DM system (no second chat engine). The active match is the sole
 * authorisation; unmatch/block closes the conversation. Text, emoji and TRC stickers only: pictures and videos can
 * never be swapped (service check + DB trigger). Also: suggestion chips, per-chat WhatsApp release, and in-chat
 * quiz / TRC-game challenges that hand off to the existing platform challenge + arena flow.
 */
import { suggestConversation } from "../engines/assist";
import { fail, LIMITS } from "../settings";
import type { ChatChallengeRow, MatchRow } from "../types";
import { DAY_MS, HOUR_MS, type Deps } from "./deps";
import { activeQuestions, loadFacts, requireViewer } from "./facts";
import { requireActiveMatch } from "./social";
import { audit, enforceRate, needUuid, oneOf, text } from "./util";

const MEDIA_LINK = /(\[trc-(?:img|vid)[:\]])|(data:(?:image|video)\/)|(\.(?:jpe?g|png|gif|webp|heic|bmp|mp4|mov|webm|avi|mkv)(?:\?\S*)?(?:\s|$))|(\/api\/media\/)/i;
const WA_LINK = /\b(?:wa\.me|api\.whatsapp\.com|chat\.whatsapp\.com)\b/i;

export const otherOf = (m: MatchRow, me: string) => (m.userA === me ? m.userB : m.userA);

export async function openChat(deps: Deps, userId: string, matchId: string) {
  await requireViewer(deps, userId);
  const m = await requireActiveMatch(deps, userId, matchId);
  let threadId: string;
  try {
    threadId = await deps.store.openThread(m.userA, m.userB);
  } catch (e) {
    if (e instanceof Error && /Blocked|No active/.test(e.message)) return fail(404, "not_found", "Match not found");
    throw e;
  }
  if (m.threadId !== threadId) await deps.store.update("matches", { id: m.id }, { threadId });
  return { threadId, matchId: m.id, otherUserId: otherOf(m, userId) };
}

export function assertTextAllowed(body: string) {
  if (MEDIA_LINK.test(body)) fail(422, "media_not_allowed", "Pictures and videos cannot be shared in Connections chats");
  if (WA_LINK.test(body)) fail(422, "whatsapp_link_blocked", "Use the chat's WhatsApp option instead of pasting a link");
}

export async function sendMessage(deps: Deps, userId: string, matchId: string, input: { body?: string; stickerId?: string | null }) {
  const { threadId } = await openChat(deps, userId, matchId);
  await enforceRate(deps, userId, "chat_message", 40, 60_000);
  if (input.stickerId) {
    if (!deps.stickers) return fail(503, "stickers_unavailable", "Stickers are unavailable right now");
    const s = await deps.stickers.resolve(userId, String(input.stickerId));
    if (!s) return fail(403, "sticker_denied", "You cannot send that sticker");
    const id = await deps.store.postThreadMessage(threadId, userId, s.phrase, {
      sticker_phrase: s.phrase, sticker_asset_url: s.assetUrl, sticker_animated_asset_url: s.animatedUrl, sticker_pack_id: s.packId, sticker_version: s.version,
    }, "sticker", String(input.stickerId));
    return { id, threadId };
  }
  const body = text(input.body, 2000, 1, "Message");
  assertTextAllowed(body);
  try {
    const id = await deps.store.postThreadMessage(threadId, userId, body, {}, "text");
    return { id, threadId };
  } catch (e) {
    if (e instanceof Error && /Pictures and videos/.test(e.message)) return fail(422, "media_not_allowed", e.message);
    if (e instanceof Error && /not authorised|Blocked/.test(e.message)) return fail(403, "chat_closed", "This conversation is closed");
    throw e;
  }
}

export async function listMessages(deps: Deps, userId: string, matchId: string, opts: { before?: number; limit?: number } = {}) {
  const { threadId, otherUserId } = await openChat(deps, userId, matchId);
  const rows = await deps.store.listThreadMessages(threadId, Math.max(1, Math.min(opts.limit ?? 50, 100)), opts.before);
  return {
    threadId, otherUserId,
    messages: rows.reverse().map((r) => ({
      id: r.id, mine: r.senderId === userId, kind: r.kind, body: r.body, createdAt: r.createdAt,
      sticker: r.stickerId ? { id: r.stickerId, assetUrl: r.metadata.sticker_asset_url ?? null, animatedUrl: r.metadata.sticker_animated_asset_url ?? null } : null,
      card: r.kind === "system" && r.metadata.type === "challenge_card" ? { chatChallengeId: r.metadata.chat_challenge_id, gameLabel: r.metadata.game_label, modeLabel: r.metadata.mode_label } : null,
    })),
  };
}

export async function suggestions(deps: Deps, userId: string, matchId: string) {
  const viewer = await requireViewer(deps, userId);
  const m = await requireActiveMatch(deps, userId, matchId);
  const other = await loadFacts(deps, otherOf(m, userId));
  if (!other || other.profile.status !== "active") return fail(404, "not_found", "Match not found");
  let last: string | null = null;
  if (m.threadId) {
    const recent = await deps.store.listThreadMessages(m.threadId, 5);
    last = recent.find((r) => r.senderId !== userId && r.kind === "text")?.body ?? null;
  }
  return suggestConversation(viewer, other, m.pillar, await activeQuestions(deps, m.pillar), last);
}

// ------------------------------------------------------------------ per-chat WhatsApp
export async function whatsappState(deps: Deps, userId: string, matchId: string) {
  const m = await requireActiveMatch(deps, userId, matchId);
  const otherId = otherOf(m, userId);
  const [mineRow, theirRow, myContact, theirContact] = await Promise.all([
    deps.store.one("chatWhatsapp", { matchId: m.id, ownerUserId: userId }),
    deps.store.one("chatWhatsapp", { matchId: m.id, ownerUserId: otherId }),
    deps.store.one("contacts", { userId }),
    deps.store.one("contacts", { userId: otherId }),
  ]);
  const theirDigits = theirContact?.whatsappE164?.replace(/\D/g, "") ?? "";
  const shared = Boolean(theirRow?.enabled && theirDigits);
  return {
    mine: { enabled: Boolean(mineRow?.enabled), hasNumber: Boolean(myContact?.whatsappE164), requestedByThem: Boolean(mineRow?.requestedAt && !mineRow.enabled) },
    theirs: { enabled: shared, requestedByMe: Boolean(theirRow?.requestedAt && !theirRow.enabled), link: shared ? `https://wa.me/${theirDigits}` : null },
  };
}

export async function setWhatsappShare(deps: Deps, userId: string, matchId: string, enabled: boolean) {
  const m = await requireActiveMatch(deps, userId, matchId);
  if (enabled) {
    const c = await deps.store.one("contacts", { userId });
    if (!c?.whatsappE164) return fail(409, "no_number", "Add your WhatsApp number in your settings first");
  }
  const now = deps.now();
  await deps.store.upsert("chatWhatsapp", { matchId: m.id, ownerUserId: userId, enabled, enabledAt: enabled ? now : null, updatedAt: now }, ["matchId", "ownerUserId"]);
  await audit(deps, { id: userId }, enabled ? "whatsapp_share_on" : "whatsapp_share_off", "match", m.id, {});
  if (enabled) {
    await deps.notifier.notify({ recipientId: otherOf(m, userId), actorId: userId, kind: "connections", title: "WhatsApp shared", body: "Your match turned on WhatsApp for your chat.", url: `/connections/matches/${m.id}`, contextType: "connections_match", contextId: m.id });
  }
  return whatsappState(deps, userId, matchId);
}

/** Either party may ASK; only the number's owner can enable. */
export async function requestWhatsapp(deps: Deps, userId: string, matchId: string) {
  const m = await requireActiveMatch(deps, userId, matchId);
  const otherId = otherOf(m, userId);
  await enforceRate(deps, userId, `wa_request:${m.id}`, 3, DAY_MS);
  const row = await deps.store.one("chatWhatsapp", { matchId: m.id, ownerUserId: otherId });
  if (row?.enabled) return whatsappState(deps, userId, matchId);
  const now = deps.now();
  await deps.store.upsert("chatWhatsapp", { matchId: m.id, ownerUserId: otherId, enabled: false, requestedAt: now, enabledAt: null, updatedAt: now }, ["matchId", "ownerUserId"]);
  await deps.notifier.notify({ recipientId: otherId, actorId: userId, kind: "connections", title: "WhatsApp request", body: "Your match asked to move this chat to WhatsApp. You decide.", url: `/connections/matches/${m.id}`, contextType: "connections_match", contextId: m.id });
  return whatsappState(deps, userId, matchId);
}

// ------------------------------------------------------------------ in-chat quiz / TRC game challenges
export function challengeGames(deps: Deps) {
  return (deps.challenges?.games() ?? [])
    .map((g) => ({ ...g, modes: g.modes.filter((m) => m.maxPlayers === 2) }))
    .filter((g) => g.modes.length > 0);
}

async function postCard(deps: Deps, userId: string, matchId: string, body: string, meta: Record<string, unknown>) {
  const { threadId } = await openChat(deps, userId, matchId);
  return deps.store.postThreadMessage(threadId, userId, body, meta, "system");
}

export async function proposeChallenge(deps: Deps, userId: string, matchId: string, input: { gameType: string; mode: string; message?: string }) {
  if (!deps.challenges) return fail(503, "challenges_unavailable", "Challenges are unavailable right now");
  await requireViewer(deps, userId);
  const m = await requireActiveMatch(deps, userId, matchId);
  const games = challengeGames(deps);
  const game = games.find((g) => g.gameType === input.gameType);
  const mode = game?.modes.find((x) => x.id === input.mode);
  if (!game || !mode) return fail(400, "invalid_input", "Pick a one-on-one game and mode");
  const otherId = otherOf(m, userId);
  const message = text(input.message ?? "", 220) || `I challenge you to ${game.label}!`;
  await enforceRate(deps, userId, "chat_challenge", LIMITS.challengesPerHour, HOUR_MS);
  if ((await deps.store.count("chatChallenges", { matchId: m.id, status: "proposed" })) > 0) return fail(409, "challenge_open", "There is already a challenge waiting in this chat");

  const created = await deps.challenges.create({ creatorId: userId, targetUserId: otherId, gameType: game.gameType, mode: mode.id, message, expiresHours: 24 });
  let row: ChatChallengeRow;
  try {
    row = await deps.store.insert("chatChallenges", {
      matchId: m.id, challengerUserId: userId, challengedUserId: otherId, gameType: game.gameType, mode: mode.id, challengeId: created.id, challengeToken: created.token,
      dmMessageId: null, message, status: "proposed", createdAt: deps.now(), respondedAt: null, expiresAt: deps.now() + 24 * HOUR_MS,
    });
  } catch (e) {
    await deps.challenges.cancel(created.id).catch(() => undefined);
    if (e instanceof Error && e.name === "StoreConflictError") return fail(409, "challenge_open", "There is already a challenge waiting in this chat");
    throw e;
  }
  const dmId = await postCard(deps, userId, m.id, `🎮 ${message}`, { type: "challenge_card", chat_challenge_id: row.id, game_label: game.label, mode_label: mode.label });
  await deps.store.update("chatChallenges", { id: row.id }, { dmMessageId: dmId });
  await audit(deps, { id: userId }, "chat_challenge_proposed", "chat_challenge", row.id, { game: game.gameType, mode: mode.id });
  const me = await loadFacts(deps, userId);
  await deps.notifier.notify({ recipientId: otherId, actorId: userId, kind: "connections", title: `${game.label} challenge`, body: `${me?.profile.displayName ?? "Your match"} challenged you from your chat.`, url: `/connections/matches/${m.id}`, contextType: "connections_challenge", contextId: row.id });
  return { id: row.id, status: row.status, gameLabel: game.label, modeLabel: mode.label, expiresAt: row.expiresAt };
}

/** Pulls the live platform challenge state into the chat row (started/completed/cancelled/expired). */
async function syncChallenge(deps: Deps, c: ChatChallengeRow): Promise<ChatChallengeRow & { redirectTo: string | null }> {
  let redirectTo: string | null = null;
  if (["proposed", "accepted"].includes(c.status)) {
    const live = c.challengeId ? await deps.challenges?.state(c.challengeId).catch(() => null) : null;
    if (live) {
      redirectTo = live.redirectTo;
      // Started matches remain joinable from Connections chat; only terminal matches are closed.
      const next = live.status === "completed"
        ? "completed"
        : live.status === "cancelled"
          ? "cancelled"
          : live.status === "expired"
            ? "expired"
            : null;
      if (next && next !== c.status) {
        const [u] = await deps.store.update("chatChallenges", { id: c.id, status: c.status }, {
          status: next,
          respondedAt: c.respondedAt ?? deps.now(),
        });
        return { ...(u ?? c), status: next, redirectTo };
      }
    }

    // A recipient may accept the chat card but the platform accept endpoint can fail transiently.
    // Keep the accepted invitation retryable, then expire both records together at the original deadline.
    const stillWaitingForLaunch = !live || live.status === "open" || live.status === "full";
    if (stillWaitingForLaunch && c.expiresAt < deps.now()) {
      if (c.challengeId) await deps.challenges?.cancel(c.challengeId).catch(() => undefined);
      const [u] = await deps.store.update("chatChallenges", { id: c.id, status: c.status }, {
        status: "expired",
        respondedAt: c.respondedAt ?? deps.now(),
      });
      return { ...(u ?? { ...c, status: "expired" as const }), status: "expired", redirectTo };
    }
  }
  return { ...c, redirectTo };
}
export async function listChallenges(deps: Deps, userId: string, matchId: string) {
  const m = await requireActiveMatch(deps, userId, matchId);
  const rows = await deps.store.select("chatChallenges", { matchId: m.id }, { order: ["createdAt", "desc"], limit: 20 });
  const out = [];
  for (const r of rows) {
    const s = await syncChallenge(deps, r);
    const game = deps.challenges?.games().find((g) => g.gameType === s.gameType);
    out.push({
      id: s.id, status: s.status, mine: s.challengerUserId === userId, message: s.message, gameLabel: game?.label ?? s.gameType,
      modeLabel: game?.modes.find((x) => x.id === s.mode)?.label ?? s.mode, expiresAt: s.expiresAt, redirectTo: s.redirectTo,
      // The token is only ever handed to the invited player (to call the existing accept endpoint) or the creator (to open the lobby).
      token: ["proposed", "accepted"].includes(s.status) ? s.challengeToken : null,
      canRespond: s.status === "proposed" && s.challengedUserId === userId,
      canCancel: s.status === "proposed" && s.challengerUserId === userId,
      canStart: s.status === "accepted" && s.challengedUserId === userId && !s.redirectTo,
    });
  }
  return out;
}

export async function respondChallenge(deps: Deps, userId: string, matchId: string, chatChallengeId: string, action: "accept" | "decline" | "cancel") {
  const act = oneOf(action, ["accept", "decline", "cancel"] as const, "action");
  const m = await requireActiveMatch(deps, userId, matchId);
  const c = await deps.store.one("chatChallenges", { id: needUuid(chatChallengeId, "challenge id"), matchId: m.id });
  if (!c) return fail(404, "not_found", "Challenge not found");
  const synced = await syncChallenge(deps, c);
  if (synced.status !== "proposed") return fail(409, "invalid_state", `This challenge is ${synced.status}`);
  if (act === "cancel" ? c.challengerUserId !== userId : c.challengedUserId !== userId) return fail(403, "not_allowed", "You cannot do that on this challenge");
  const next = act === "accept" ? "accepted" : act === "decline" ? "declined" : "cancelled";
  const [u] = await deps.store.update("chatChallenges", { id: c.id, status: "proposed" }, { status: next, respondedAt: deps.now() });
  if (!u) return fail(409, "invalid_state", "This challenge was just updated");
  const other = otherOf(m, userId);
  const me = await loadFacts(deps, userId);
  const name = me?.profile.displayName ?? "Your match";
  if (act !== "accept" && c.challengeId) await deps.challenges?.cancel(c.challengeId).catch(() => undefined);
  await postCard(deps, userId, m.id, act === "accept" ? `✅ ${name} accepted the challenge` : act === "decline" ? `${name} declined the challenge` : `${name} withdrew the challenge`, { type: "challenge_update", chat_challenge_id: c.id, status: next });
  await audit(deps, { id: userId }, `chat_challenge_${next}`, "chat_challenge", c.id, {});
  if (act === "accept") {
    await deps.notifier.notify({ recipientId: other, actorId: userId, kind: "connections", title: "Challenge accepted", body: `${name} accepted. Head to your chat to start.`, url: `/connections/matches/${m.id}`, contextType: "connections_challenge", contextId: c.id });
    // The client now calls the platform accept endpoint (/api/challenges/:token/accept) which starts the match.
    return { status: next, token: c.challengeToken, acceptPath: c.challengeToken ? `/api/challenges/${encodeURIComponent(c.challengeToken)}/accept` : null, lobbyPath: c.challengeToken ? `/challenge/${encodeURIComponent(c.challengeToken)}` : null };
  }
  return { status: next, token: null, acceptPath: null, lobbyPath: null };
}