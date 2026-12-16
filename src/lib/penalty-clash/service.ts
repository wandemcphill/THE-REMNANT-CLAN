/**
 * Penalty Clash application service: team setup, practice/computer/career drills, private rooms + invitations,
 * tournaments, trophy cabinet and records. It orchestrates the pure shootout engine, the Arena service
 * (realtime, CAS commits, projections) and a `PcStore` (rooms, paid operations, statistics).
 *
 * Money rules (enforced again in SQL): ordinary spendable TRC Coin only, price read server-side, explicit confirm,
 * idempotency key, atomic debit + resource creation. Nothing here ever wagers or pays out a prize.
 */

import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { ArenaMatchRecord, ArenaServerService } from "@/lib/arena/server-service";
import { buildAiRoster, hash32, isAiDifficulty } from "./ai";
import { buildShootoutStartedEvent, initialShootoutEngine, isShootoutEngine } from "./arena-engine";
import { buildFinalizePayload } from "./finalize";
import type { AIDifficulty, CharacterAppearance, GameModeType, TeamRoster } from "./game-types";
import { RosterValidationError, sanitizeAppearance, sanitizeRoster } from "./roster";
import { clampInt, PC_MAX_PENALTIES, PC_MIN_PENALTIES } from "./rules";
import {
  cleanName,
  capRoster,
  defaultRosterFor,
  DEFAULT_BALL_SKIN,
  DEFAULT_ENVIRONMENT,
  sanitizeBallSkin,
  sanitizeCustomBall,
  sanitizeEnvironment,
  sanitizeRoomConfig,
} from "./setup";
import { quoteFor, validateSettingsPatch } from "./settings";
import { createShootoutState, type ShootoutSeat, type ShootoutState } from "./shootout";
import type { PcQueueResult, PcStore } from "./store";
import { advancementPatches, buildFixtures, resolveOutcome, roundRobinStandings } from "./tournament";
import {
  PcError,
  type PcCareerSession,
  type PcFixture,
  type PcInvite,
  type PcLeaderboardMetric,
  type PcLineup,
  type PcPaidOperation,
  type PcProfileRef,
  type PcQuote,
  type PcRoom,
  type PcSettings,
  type PcTournament,
} from "./types";

export interface PcServiceDeps {
  store: PcStore;
  arena: () => ArenaServerService;
  now?: () => number;
  /** Server-only entropy so a match seed cannot be predicted from its (public) id. */
  rngSalt?: string;
}

export interface PaidInput {
  confirm?: unknown;
  expectedAmount?: unknown;
  idempotencyKey?: unknown;
}

const MAX_NAME = { room: 40, tournament: 48 };

function strictBool(v: unknown): boolean {
  return v === true;
}

function parsePaid(input: PaidInput): { confirm: boolean; expectedAmount: number; idempotencyKey: string } {
  const key = typeof input.idempotencyKey === "string" ? input.idempotencyKey.trim() : "";
  if (key.length < 8 || key.length > 120) throw new PcError("invalid_request", "An idempotencyKey of 8-120 characters is required", 400);
  const amount = Number(input.expectedAmount);
  if (!Number.isFinite(amount) || amount < 0) throw new PcError("invalid_request", "expectedAmount (the quoted price) is required", 400);
  return { confirm: strictBool(input.confirm), expectedAmount: amount, idempotencyKey: key };
}

export class PenaltyClashService {
  private readonly store: PcStore;
  private readonly now: () => number;

  constructor(private readonly deps: PcServiceDeps) {
    this.store = deps.store;
    this.now = deps.now ?? (() => Date.now());
  }

  /* ───────────────────────── settings & quotes ───────────────────────── */

  async getSettings(): Promise<PcSettings> {
    return this.store.getSettings();
  }

  async assertEnabled(): Promise<PcSettings> {
    const s = await this.store.getSettings();
    if (!s.enabled) throw new PcError("disabled", "Penalty Clash is currently unavailable.", 503);
    return s;
  }

  async getQuote(userId: string, operation: PcPaidOperation): Promise<PcQuote> {
    const s = await this.store.getSettings();
    const seasonPassActive = operation === "career" ? await this.store.hasActiveSeasonPass(userId, s.seasonPassDays) : false;
    return quoteFor(s, operation, { seasonPassActive });
  }

  async publicConfig(userId: string) {
    const s = await this.store.getSettings();
    const quotes = {
      room: await this.getQuote(userId, "room"),
      tournament: await this.getQuote(userId, "tournament"),
      career: await this.getQuote(userId, "career"),
    };
    const balance = await this.store.getSpendableBalance(userId).catch(() => null);
    return {
      enabled: s.enabled,
      balance,
      rulesVersion: s.rulesVersion,
      pricesEnabled: s.pricesEnabled,
      quotes,
      tournamentSizes: s.tournamentSizes,
      tournamentFormats: s.tournamentFormats,
      penaltiesPerTeamDefault: s.penaltiesPerTeamDefault,
      careerModel: s.careerModel,
      careerSessionAttempts: s.careerSessionAttempts,
      lockTimeoutSeconds: s.lockTimeoutSeconds,
    };
  }

  async adminUpdateSettings(adminUserId: string, raw: unknown): Promise<PcSettings> {
    const patch = validateSettingsPatch(raw);
    if (Object.keys(patch).length === 0) throw new PcError("invalid_settings", "No settings supplied", 400);
    return this.store.updateSettings(patch, adminUserId);
  }

  /* ───────────────────────── team setup ───────────────────────── */

  private async profileFor(userId: string): Promise<PcProfileRef> {
    const [p] = await this.store.getProfiles([userId]);
    return p ?? { id: userId, username: "member", displayName: "Member" };
  }

  async getTeamSetup(userId: string) {
    const lineup = await this.store.getActiveLineup(userId);
    if (lineup) return { lineup, isDefault: false };
    const profile = await this.profileFor(userId);
    const fallback: PcLineup = {
      userId,
      version: 0,
      teamName: defaultRosterFor(profile.displayName).teamName,
      roster: defaultRosterFor(profile.displayName),
      environment: DEFAULT_ENVIRONMENT,
      ballSkin: DEFAULT_BALL_SKIN,
      customBall: null,
      createdAt: new Date(this.now()).toISOString(),
    };
    return { lineup: fallback, isDefault: true };
  }

  async saveTeamSetup(userId: string, raw: unknown): Promise<PcLineup> {
    await this.assertEnabled();
    const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const { lineup } = await this.getTeamSetup(userId);
    let roster: TeamRoster;
    try {
      roster = sanitizeRoster(src.roster, lineup.roster);
    } catch (e) {
      if (e instanceof RosterValidationError) throw new PcError("invalid_roster", e.message, 400);
      throw e;
    }
    const name = cleanName(roster.teamName, 2, 24);
    if (!name) throw new PcError("invalid_roster", "Team name must be 2-24 characters", 400);
    roster = { ...roster, teamName: name };
    return this.store.saveLineup(userId, {
      roster,
      environment: sanitizeEnvironment(src.environment),
      ballSkin: sanitizeBallSkin(src.ballSkin),
      customBall: sanitizeCustomBall(src.customBall),
    });
  }

  async listCharacters(userId: string) {
    return this.store.listCharacters(userId);
  }

  async saveCharacter(userId: string, raw: unknown) {
    const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const kind = src.kind === "goalkeeper" ? "goalkeeper" : "shooter";
    const { lineup } = await this.getTeamSetup(userId);
    let appearance: CharacterAppearance;
    try {
      const fallback = kind === "goalkeeper" ? lineup.roster.goalkeeper : lineup.roster.shooters[0];
      appearance = sanitizeAppearance(src.appearance, `char-${randomBytes(3).toString("hex")}`, fallback);
    } catch (e) {
      if (e instanceof RosterValidationError) throw new PcError("invalid_roster", e.message, 400);
      throw e;
    }
    await this.store.saveCharacter(userId, appearance.id, kind, appearance);
    return { characterId: appearance.id, kind, appearance };
  }

  async deleteCharacter(userId: string, characterId: string) {
    await this.store.deleteCharacter(userId, characterId);
  }

  /* ───────────────────────── match plumbing ───────────────────────── */

  private seedFor(matchId: string): number {
    const salt = this.deps.rngSalt ?? "";
    return createHash("sha256").update(`pc-seed:${salt}:${matchId}`).digest().readUInt32BE(0);
  }

  private async humanSeat(userId: string, roster?: TeamRoster): Promise<Omit<ShootoutSeat, "seat">> {
    const profile = await this.profileFor(userId);
    const { lineup } = await this.getTeamSetup(userId);
    return { userId, ai: null, displayName: profile.displayName, roster: roster ?? lineup.roster };
  }

  private aiSeat(difficulty: AIDifficulty, shooterCount: number, seed: number): Omit<ShootoutSeat, "seat"> {
    const roster = buildAiRoster({ difficulty, shooterCount, seed });
    return { userId: null, ai: difficulty, displayName: roster.teamName, roster };
  }

  /** Registers + starts the authoritative Arena match. Deterministic for a given matchId so a retry can heal. */
  private async launch(state: ShootoutState, broadcastDelayMs = 0): Promise<void> {
    const arena = this.deps.arena();
    if (await arena.getMatchRecord(state.matchId)) return;
    await arena.registerMatch({
      matchId: state.matchId,
      status: "live",
      broadcastDelayMs,
      initialEngine: initialShootoutEngine(state),
      initialEvents: [buildShootoutStartedEvent({ state, occurredAtMs: this.now(), broadcastDelayMs })],
    });
  }

  private async rules(extra?: { penaltiesPerTeam?: number; allowSubstitutions?: boolean }) {
    const s = await this.store.getSettings();
    return {
      penaltiesPerTeam: extra?.penaltiesPerTeam ?? s.penaltiesPerTeamDefault,
      allowSubstitutions: extra?.allowSubstitutions ?? true,
      maxSubstitutionsPerMatch: s.maxSubstitutions,
      lockTimeoutMs: s.lockTimeoutSeconds * 1000,
    };
  }

  private parseDifficulty(raw: unknown): AIDifficulty {
    return isAiDifficulty(raw) ? raw : "normal";
  }

  /** Free, unrated drill against the computer (never feeds ratings, leaderboards or the overall record). */
  async startPractice(userId: string, raw: unknown): Promise<{ matchId: string }> {
    await this.assertEnabled();
    const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const role = src.role === "goalkeeper" ? "goalkeeper" : src.role === "complete" ? "complete" : "shooter";
    const target = clampInt(src.targetAttempts, 3, 30, 10);
    const matchId = randomUUID();
    const seed = this.seedFor(matchId);
    const difficulty = this.parseDifficulty(src.difficulty);
    const { lineup } = await this.getTeamSetup(userId);
    const state = createShootoutState({
      matchId,
      mode: "practice",
      ranked: false,
      seed,
      home: await this.humanSeat(userId),
      away: this.aiSeat(difficulty, 5, seed),
      environment: lineup.environment,
      ballSkin: lineup.ballSkin,
      rules: await this.rules(),
      drill: { role, targetAttempts: target },
      nowMs: this.now(),
    });
    await this.launch(state);
    return { matchId };
  }

  /** Free full shootout against the computer. Excluded from ratings and public leaderboards. */
  async startComputerMatch(userId: string, raw: unknown): Promise<{ matchId: string }> {
    await this.assertEnabled();
    const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const matchId = randomUUID();
    const seed = this.seedFor(matchId);
    const difficulty = this.parseDifficulty(src.difficulty);
    const penalties = clampInt(src.penaltiesPerTeam, PC_MIN_PENALTIES, PC_MAX_PENALTIES, 5);
    const { lineup } = await this.getTeamSetup(userId);
    const state = createShootoutState({
      matchId,
      mode: "computer",
      ranked: false,
      seed,
      home: await this.humanSeat(userId),
      away: this.aiSeat(difficulty, lineup.roster.shooters.length, seed),
      environment: lineup.environment,
      ballSkin: lineup.ballSkin,
      rules: await this.rules({ penaltiesPerTeam: penalties }),
      nowMs: this.now(),
    });
    await this.launch(state);
    return { matchId };
  }

  /**
   * Head-to-head shootout between two members that was arranged elsewhere (an accepted challenge link or a staff
   * launch). Free, unrated, uses each member's saved team. `matchId` is deterministic when supplied so a retried
   * accept cannot create two matches.
   */
  async startHeadToHead(input: {
    homeUserId: string;
    awayUserId: string;
    matchId?: string;
    broadcastDelayMs?: number;
    penaltiesPerTeam?: number;
    /** quick_friendly is the rated queue channel; everything arranged elsewhere stays an unrated riend_room. */
    mode?: "friend_room" | "quick_friendly";
  }): Promise<{ matchId: string }> {
    await this.assertEnabled();
    if (input.homeUserId === input.awayUserId) throw new PcError("invalid_request", "A match needs two different players.", 400);
    if (await this.store.isBlockedEitherWay(input.homeUserId, input.awayUserId)) {
      throw new PcError("forbidden", "These members cannot play each other.", 403);
    }
    const matchId = input.matchId ?? randomUUID();
    const [home, away] = await Promise.all([this.getTeamSetup(input.homeUserId), this.getTeamSetup(input.awayUserId)]);
    const state = createShootoutState({
      matchId,
      mode: input.mode ?? "friend_room",
      ranked: input.mode === "quick_friendly",
      seed: this.seedFor(matchId),
      home: await this.humanSeat(input.homeUserId),
      away: await this.humanSeat(input.awayUserId),
      environment: home.lineup.environment,
      ballSkin: home.lineup.ballSkin,
      rules: await this.rules({
        penaltiesPerTeam: input.penaltiesPerTeam ? clampInt(input.penaltiesPerTeam, PC_MIN_PENALTIES, PC_MAX_PENALTIES, 5) : undefined,
      }),
      nowMs: this.now(),
    });
    void away;
    await this.launch(state, Math.max(0, Math.min(60_000, input.broadcastDelayMs ?? 0)));
    return { matchId };
  }

  /* ───────────────────────── quick match queue (free, rated human vs human) ───────────────────────── */

  private async resolveQueue(result: PcQueueResult): Promise<{ status: "idle" | "waiting" } | { status: "matched"; matchId: string }> {
    if (result.status !== "matched") return { status: result.status };
    // Both members' status calls may arrive first; the deterministic matchId makes this launch idempotent.
    await this.startHeadToHead({
      homeUserId: result.homeUserId,
      awayUserId: result.awayUserId,
      matchId: result.matchId,
      mode: "quick_friendly",
    });
    return { status: "matched", matchId: result.matchId };
  }

  async queueJoin(userId: string) {
    await this.assertEnabled();
    return this.resolveQueue(await this.store.queueJoin(userId));
  }

  async queueStatus(userId: string) {
    return this.resolveQueue(await this.store.queueStatus(userId));
  }

  async queueLeave(userId: string) {
    return { left: await this.store.queueLeave(userId) };
  }

  /* ───────────────────────── career (paid) ───────────────────────── */

  async careerOverview(userId: string) {
    const [quote, sessions, identity, settings] = await Promise.all([
      this.getQuote(userId, "career"),
      this.store.listCareerSessions(userId, 20),
      this.store.getCareerIdentity(userId),
      this.store.getSettings(),
    ]);
    return { quote, sessions, identity, targetAttempts: settings.careerSessionAttempts };
  }

  async saveCareerIdentity(userId: string, raw: unknown) {
    const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const { lineup } = await this.getTeamSetup(userId);
    const shooter = sanitizeAppearance(src.shooter, "career-shooter", lineup.roster.shooters[0]);
    const goalkeeper = sanitizeAppearance(src.goalkeeper, "career-keeper", lineup.roster.goalkeeper);
    await this.store.saveCareerIdentity({
      userId,
      shooter,
      goalkeeper,
      environment: sanitizeEnvironment(src.environment ?? lineup.environment),
      ballSkin: sanitizeBallSkin(src.ballSkin ?? lineup.ballSkin),
    });
  }

  async startCareer(userId: string, raw: unknown): Promise<{ sessionId: string; matchId: string; replayed: boolean; amount: number }> {
    const settings = await this.assertEnabled();
    const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const paid = parsePaid(src as PaidInput);
    const format = src.format === "goalkeeper" ? "goalkeeper" : src.format === "complete" ? "complete" : "shooter";
    const difficulty = this.parseDifficulty(src.difficulty);
    const result = await this.store.startCareerPaid({
      userId,
      ...paid,
      career: {
        format,
        config: { difficulty },
        targetAttempts: settings.careerSessionAttempts,
        matchId: randomUUID(),
      },
    });
    const session = await this.store.getCareerSession(result.resourceId);
    if (!session) throw new PcError("storage_error", "Career session was not created", 500);
    await this.ensureCareerMatch(session);
    return { sessionId: session.id, matchId: session.arenaMatchId, replayed: result.replayed, amount: result.amount };
  }

  /** Heals a paid session whose Arena match was never registered (crash between payment and launch). */
  private async ensureCareerMatch(session: PcCareerSession): Promise<void> {
    const arena = this.deps.arena();
    if (await arena.getMatchRecord(session.arenaMatchId)) return;
    const identity = await this.store.getCareerIdentity(session.userId);
    const { lineup } = await this.getTeamSetup(session.userId);
    const difficulty = this.parseDifficulty(session.config.difficulty);
    const seed = this.seedFor(session.arenaMatchId);
    let roster = lineup.roster;
    if (identity) {
      roster = { ...roster, shooters: [identity.shooter], designatedShooterId: identity.shooter.id, goalkeeper: identity.goalkeeper, orderMode: "designated" };
    }
    const state = createShootoutState({
      matchId: session.arenaMatchId,
      mode: "career",
      ranked: false,
      seed,
      home: await this.humanSeat(session.userId, roster),
      away: this.aiSeat(difficulty, 1, seed),
      environment: identity?.environment ?? lineup.environment,
      ballSkin: identity?.ballSkin ?? lineup.ballSkin,
      rules: await this.rules(),
      drill: { role: session.format, targetAttempts: session.targetAttempts },
      links: { careerSessionId: session.id },
      nowMs: this.now(),
    });
    await this.launch(state);
  }

  /* ───────────────────────── private rooms ───────────────────────── */

  private assertMember(room: PcRoom, userId: string) {
    if (room.hostUserId !== userId && room.guestUserId !== userId) throw new PcError("forbidden", "You are not part of this room.", 403);
  }

  private async liveRoom(id: string): Promise<PcRoom> {
    let room = await this.store.getRoom(id);
    if (!room) throw new PcError("not_found", "Room not found.", 404);
    if ((room.status === "waiting" || room.status === "ready") && Date.parse(room.expiresAt) < this.now()) {
      room = (await this.store.updateRoom(id, { status: "expired" }, ["waiting", "ready"])) ?? { ...room, status: "expired" };
    }
    return room;
  }

  async createRoom(userId: string, raw: unknown) {
    const settings = await this.assertEnabled();
    const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const name = cleanName(src.name, 2, MAX_NAME.room);
    if (!name) throw new PcError("invalid_request", "Room name must be 2-40 characters", 400);
    const paid = parsePaid(src as PaidInput);
    const result = await this.store.createRoomPaid({ userId, ...paid, room: { name, config: sanitizeRoomConfig(src.config, settings) } });
    const room = await this.store.getRoom(result.resourceId);
    return { room, replayed: result.replayed, amount: result.amount };
  }

  async joinRoomByCode(userId: string, rawCode: unknown): Promise<PcRoom> {
    await this.assertEnabled();
    const code = typeof rawCode === "string" ? rawCode.trim().toUpperCase() : "";
    if (!/^[A-Z0-9]{6}$/.test(code)) throw new PcError("invalid_request", "Enter the 6-character room code.", 400);
    const found = await this.store.getRoomByCode(code);
    if (!found) throw new PcError("not_found", "No open room has that code.", 404);
    const room = await this.liveRoom(found.id);
    return this.seatGuest(userId, room);
  }

  private async seatGuest(userId: string, room: PcRoom): Promise<PcRoom> {
    if (room.hostUserId === userId) return room;
    if (room.guestUserId === userId) return room;
    if (room.status !== "waiting" && room.status !== "ready") throw new PcError("room_closed", "This room is no longer open.", 409);
    if (room.guestUserId) throw new PcError("room_full", "This room already has two players.", 409);
    if (await this.store.isBlockedEitherWay(room.hostUserId, userId)) throw new PcError("forbidden", "You cannot join this room.", 403);
    const updated = await this.store.updateRoom(room.id, { guestUserId: userId, status: "waiting", guestReady: false, hostReady: false }, ["waiting"]);
    if (!updated || updated.guestUserId !== userId) throw new PcError("room_full", "This room already has two players.", 409);
    return updated;
  }

  async inviteToRoom(hostId: string, roomId: string, rawUsername: unknown) {
    await this.assertEnabled();
    const room = await this.liveRoom(roomId);
    if (room.hostUserId !== hostId) throw new PcError("forbidden", "Only the host can invite players.", 403);
    if (room.status !== "waiting" || room.guestUserId) throw new PcError("room_closed", "This room is not accepting invitations.", 409);
    const username = typeof rawUsername === "string" ? rawUsername.replace(/^@+/, "").trim() : "";
    if (username.length < 2) throw new PcError("invalid_request", "Enter a member username.", 400);
    const [target] = await this.store.findProfilesByUsername([username]);
    if (!target) throw new PcError("not_found", `No TRC member found for @${username}.`, 404);
    if (target.id === hostId) throw new PcError("invalid_request", "You cannot invite yourself.", 400);
    if (await this.store.isBlockedEitherWay(hostId, target.id)) throw new PcError("forbidden", "You cannot invite this member.", 403);
    const invite = await this.store.createInvite(room.id, hostId, target.id);
    return { invite, to: target };
  }

  async respondToInvite(userId: string, inviteId: string, accept: boolean) {
    await this.assertEnabled();
    const invite = await this.store.getInvite(inviteId);
    if (!invite || invite.toUserId !== userId) throw new PcError("not_found", "Invitation not found.", 404);
    if (invite.status !== "pending") throw new PcError("invite_closed", `This invitation was already ${invite.status}.`, 409);
    if (!accept) {
      await this.store.updateInvite(inviteId, "declined");
      return { invite: { ...invite, status: "declined" as const }, room: null };
    }
    const room = await this.liveRoom(invite.roomId);
    const seated = await this.seatGuest(userId, room);
    await this.store.updateInvite(inviteId, "accepted");
    return { invite: { ...invite, status: "accepted" as const }, room: seated };
  }

  async revokeInvite(hostId: string, inviteId: string) {
    const invite = await this.store.getInvite(inviteId);
    if (!invite) throw new PcError("not_found", "Invitation not found.", 404);
    const room = await this.store.getRoom(invite.roomId);
    if (!room || room.hostUserId !== hostId) throw new PcError("forbidden", "Only the host can revoke invitations.", 403);
    await this.store.updateInvite(inviteId, "revoked");
  }

  async setReady(userId: string, roomId: string, ready: boolean) {
    await this.assertEnabled();
    const room = await this.liveRoom(roomId);
    this.assertMember(room, userId);
    if (room.status !== "waiting" && room.status !== "ready") throw new PcError("room_closed", "This room is no longer open.", 409);
    if (!room.guestUserId) throw new PcError("room_not_full", "Wait for your opponent to join.", 409);
    const isHost = room.hostUserId === userId;
    const hostReady = isHost ? ready : room.hostReady;
    const guestReady = isHost ? room.guestReady : ready;
    const updated = await this.store.updateRoom(
      roomId,
      { hostReady, guestReady, status: hostReady && guestReady ? "ready" : "waiting" },
      ["waiting", "ready"],
    );
    if (!updated) throw new PcError("room_closed", "This room is no longer open.", 409);
    return updated;
  }

  async startRoom(userId: string, roomId: string): Promise<{ matchId: string }> {
    const settings = await this.assertEnabled();
    const room = await this.liveRoom(roomId);
    if (room.hostUserId !== userId) throw new PcError("forbidden", "Only the host can start the match.", 403);
    if (room.status === "active" && room.arenaMatchId) {
      await this.launchRoomMatch(room, room.arenaMatchId, settings);
      return { matchId: room.arenaMatchId };
    }
    if (room.status !== "ready" || !room.guestUserId || !room.hostReady || !room.guestReady) {
      throw new PcError("not_ready", "Both players must be ready before the match can start.", 409);
    }
    const matchId = randomUUID();
    const claimed = await this.store.updateRoom(roomId, { status: "active", arenaMatchId: matchId }, ["ready"]);
    if (!claimed) {
      const again = await this.store.getRoom(roomId);
      if (again?.arenaMatchId) return { matchId: again.arenaMatchId };
      throw new PcError("conflict", "The room changed; try again.", 409);
    }
    try {
      await this.launchRoomMatch(claimed, matchId, settings);
    } catch (err) {
      await this.store.updateRoom(roomId, { status: "ready", arenaMatchId: null }, ["active"]);
      throw err;
    }
    return { matchId };
  }

  private async launchRoomMatch(room: PcRoom, matchId: string, settings: PcSettings) {
    if (!room.guestUserId) throw new PcError("not_ready", "Room has no opponent.", 409);
    const seed = this.seedFor(matchId);
    const [hostSetup, guestSetup] = await Promise.all([this.getTeamSetup(room.hostUserId), this.getTeamSetup(room.guestUserId)]);
    const limit = room.config.shooterCountLimit;
    const state = createShootoutState({
      matchId,
      mode: "friend_room",
      ranked: false,
      seed,
      home: await this.humanSeat(room.hostUserId, capRoster(hostSetup.lineup.roster, limit)),
      away: await this.humanSeat(room.guestUserId, capRoster(guestSetup.lineup.roster, limit)),
      environment: room.config.environment,
      ballSkin: room.config.ballSkin,
      rules: await this.rules({ penaltiesPerTeam: room.config.penaltiesPerTeam, allowSubstitutions: room.config.allowSubstitutions }),
      links: { roomId: room.id },
      nowMs: this.now(),
    });
    void settings;
    await this.launch(state);
  }

  async cancelRoom(userId: string, roomId: string) {
    const room = await this.liveRoom(roomId);
    if (room.hostUserId !== userId) throw new PcError("forbidden", "Only the host can cancel the room.", 403);
    const updated = await this.store.updateRoom(roomId, { status: "cancelled" }, ["waiting", "ready"]);
    if (!updated) throw new PcError("room_closed", "This room can no longer be cancelled.", 409);
    return updated;
  }

  async roomView(userId: string, roomId: string) {
    const room = await this.liveRoom(roomId);
    this.assertMember(room, userId);
    const [profiles, invites] = await Promise.all([
      this.store.getProfiles([room.hostUserId, ...(room.guestUserId ? [room.guestUserId] : [])]),
      room.hostUserId === userId ? this.store.listInvitesForRoom(room.id) : Promise.resolve([] as PcInvite[]),
    ]);
    const invitedProfiles = await this.store.getProfiles(invites.map((i) => i.toUserId));
    return {
      room,
      viewerRole: room.hostUserId === userId ? ("host" as const) : ("guest" as const),
      host: profiles.find((p) => p.id === room.hostUserId) ?? null,
      guest: profiles.find((p) => p.id === room.guestUserId) ?? null,
      invites: invites.map((i) => ({ ...i, to: invitedProfiles.find((p) => p.id === i.toUserId) ?? null })),
    };
  }

  async myRooms(userId: string) {
    await this.store.expireDueRooms(new Date(this.now()).toISOString());
    const [rooms, invites] = await Promise.all([this.store.listRoomsForUser(userId, 30), this.store.listInvitesForUser(userId)]);
    const roomIds = new Set(invites.map((i) => i.roomId));
    const inviteRooms = (await Promise.all([...roomIds].map((id) => this.store.getRoom(id)))).filter((r): r is PcRoom => Boolean(r));
    const people = await this.store.getProfiles([...new Set([...rooms.map((r) => r.hostUserId), ...inviteRooms.map((r) => r.hostUserId)])]);
    return {
      rooms: rooms.filter((r) => ["waiting", "ready", "active"].includes(r.status)),
      history: rooms.filter((r) => ["completed", "cancelled", "expired"].includes(r.status)).slice(0, 10),
      invites: invites.map((i) => {
        const room = inviteRooms.find((r) => r.id === i.roomId) ?? null;
        return { ...i, roomName: room?.name ?? "Room", hostName: people.find((p) => p.id === room?.hostUserId)?.displayName ?? "Host", roomOpen: room ? room.status === "waiting" && !room.guestUserId : false };
      }),
    };
  }

  async friendSuggestions(userId: string) {
    return this.store.listMutualFollows(userId, 25);
  }

  /* ───────────────────────── tournaments ───────────────────────── */

  async createTournament(userId: string, raw: unknown) {
    const settings = await this.assertEnabled();
    const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    const name = cleanName(src.name, 3, MAX_NAME.tournament);
    if (!name) throw new PcError("invalid_request", "Tournament name must be 3-48 characters", 400);
    const format = src.format === "round_robin" ? "round_robin" : "single_elimination";
    if (!settings.tournamentFormats.includes(format)) throw new PcError("invalid_request", `Format ${format} is not available.`, 400);
    const maxEntries = clampInt(src.maxEntries, 2, 32, settings.tournamentSizes[0] ?? 4);
    if (!settings.tournamentSizes.includes(maxEntries)) throw new PcError("invalid_request", `Allowed sizes: ${settings.tournamentSizes.join(", ")}`, 400);
    const paid = parsePaid(src as PaidInput);
    const { lineup } = await this.getTeamSetup(userId);
    const description = (cleanName(src.description, 0, 200) ?? "").slice(0, 200);
    const edition = cleanName(src.edition, 2, 24) ?? `Season ${new Date(this.now()).getUTCFullYear()}`;
    const result = await this.store.createTournamentPaid({
      userId,
      ...paid,
      tournament: {
        name,
        description,
        visibility: src.visibility === "private" ? "private" : "public",
        format,
        maxEntries,
        penaltiesPerTeam: clampInt(src.penaltiesPerTeam, PC_MIN_PENALTIES, PC_MAX_PENALTIES, settings.penaltiesPerTeamDefault),
        environment: sanitizeEnvironment(src.environment),
        ballSkin: sanitizeBallSkin(src.ballSkin),
        edition,
        organiserPlays: src.organiserPlays !== false,
        organiserTeamName: lineup.teamName,
      },
    });
    const tournament = await this.store.getTournament(result.resourceId);
    return { tournament, code: result.code ?? tournament?.joinCode ?? null, replayed: result.replayed, amount: result.amount };
  }

  async joinTournament(userId: string, raw: unknown) {
    await this.assertEnabled();
    const src = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
    let t: PcTournament | null = null;
    if (typeof src.code === "string" && src.code.trim()) t = await this.store.getTournamentByCode(src.code.trim());
    else if (typeof src.tournamentId === "string") t = await this.store.getTournament(src.tournamentId);
    if (!t) throw new PcError("not_found", "Tournament not found.", 404);
    const viaCode = typeof src.code === "string" && src.code.trim().toUpperCase() === t.joinCode;
    if (t.visibility === "private" && !viaCode) throw new PcError("forbidden", "This tournament is private; enter its join code.", 403);
    if (t.status !== "registration") throw new PcError("closed", "Registration for this tournament has closed.", 409);
    const entries = await this.store.listEntries(t.id);
    if (entries.some((e) => e.userId === userId)) return { tournament: t, joined: false };
    if (entries.length >= t.maxEntries) throw new PcError("full", "This tournament is full.", 409);
    const { lineup } = await this.getTeamSetup(userId);
    const added = await this.store.addEntry(t.id, userId, lineup.teamName);
    return { tournament: t, joined: added };
  }

  async leaveTournament(userId: string, tournamentId: string) {
    const t = await this.store.getTournament(tournamentId);
    if (!t) throw new PcError("not_found", "Tournament not found.", 404);
    if (t.status !== "registration") throw new PcError("closed", "You can only leave during registration.", 409);
    await this.store.removeEntry(tournamentId, userId);
  }

  /** Deterministic shuffle so a retried start produces identical seeding and identical fixtures. */
  private seededOrder(tournamentId: string, ids: string[]): string[] {
    const base = this.seedFor(tournamentId);
    return [...ids].sort((a, b) => hash32(base, 0, hashStr(a)) - hash32(base, 0, hashStr(b)) || a.localeCompare(b));
  }

  async startTournament(userId: string, tournamentId: string) {
    await this.assertEnabled();
    const t = await this.store.getTournament(tournamentId);
    if (!t) throw new PcError("not_found", "Tournament not found.", 404);
    if (t.organiserUserId !== userId) throw new PcError("forbidden", "Only the organiser can start the tournament.", 403);
    if (t.status === "registration") {
      const entries = await this.store.listEntries(tournamentId);
      if (entries.length < 2) throw new PcError("not_enough_entrants", "At least 2 entrants are required.", 409);
      await this.store.setTournamentStatus(tournamentId, "in_progress", ["registration"]);
    } else if (t.status !== "in_progress") {
      throw new PcError("closed", "This tournament cannot be started.", 409);
    }
    return this.ensureFixtures(tournamentId);
  }

  /** Builds fixtures if they are missing (also heals a crash between the status flip and the insert). */
  private async ensureFixtures(tournamentId: string): Promise<PcFixture[]> {
    const t = await this.store.getTournament(tournamentId);
    if (!t) throw new PcError("not_found", "Tournament not found.", 404);
    let fixtures = await this.store.listFixtures(tournamentId);
    if (fixtures.length === 0) {
      const entries = await this.store.listEntries(tournamentId);
      const order = this.seededOrder(tournamentId, entries.map((e) => e.userId));
      await this.store.seedEntries(tournamentId, order);
      await this.store.upsertFixtures(tournamentId, buildFixtures(tournamentId, t.format, order));
      fixtures = await this.store.listFixtures(tournamentId);
    }
    return fixtures;
  }

  /** A fixture player checks in; the match is created the moment BOTH players have done so. */
  async checkInFixture(userId: string, tournamentId: string, fixtureKey: string) {
    await this.assertEnabled();
    const t = await this.store.getTournament(tournamentId);
    if (!t || t.status !== "in_progress") throw new PcError("not_ready", "This tournament is not in progress.", 409);
    const result = await this.store.checkinFixture(tournamentId, fixtureKey, userId);
    if (result.arenaMatchId) {
      await this.launchFixtureMatch(t, fixtureKey, result.arenaMatchId);
    }
    return { status: result.status, matchId: result.arenaMatchId, checkedIn: result.checkins.includes(userId), checkins: result.checkins };
  }

  private async launchFixtureMatch(t: PcTournament, fixtureKey: string, matchId: string) {
    const fixtures = await this.store.listFixtures(t.id);
    const f = fixtures.find((x) => x.fixtureKey === fixtureKey);
    if (!f?.slot1UserId || !f.slot2UserId) throw new PcError("not_ready", "Fixture is missing a player.", 409);
    const seed = this.seedFor(matchId);
    const state = createShootoutState({
      matchId,
      mode: "tournament",
      ranked: false,
      seed,
      home: await this.humanSeat(f.slot1UserId),
      away: await this.humanSeat(f.slot2UserId),
      environment: t.environment,
      ballSkin: t.ballSkin,
      rules: await this.rules({ penaltiesPerTeam: t.penaltiesPerTeam }),
      links: { tournamentId: t.id, fixtureId: fixtureKey },
      nowMs: this.now(),
    });
    await this.launch(state);
  }

  async tournamentView(viewerId: string | null, tournamentId: string) {
    const t = await this.store.getTournament(tournamentId);
    if (!t) throw new PcError("not_found", "Tournament not found.", 404);
    const entries = await this.store.listEntries(tournamentId);
    if (t.visibility === "private" && viewerId !== t.organiserUserId && !entries.some((e) => e.userId === viewerId)) {
      throw new PcError("forbidden", "This tournament is private.", 403);
    }
    let fixtures = await this.store.listFixtures(tournamentId);
    if (t.status === "in_progress" && fixtures.length === 0) fixtures = await this.ensureFixtures(tournamentId);
    const people = await this.store.getProfiles([...new Set([...entries.map((e) => e.userId), t.organiserUserId])]);
    const standings =
      t.format === "round_robin" && fixtures.length
        ? roundRobinStandings(fixtures, [...entries].sort((a, b) => (a.seed ?? 99) - (b.seed ?? 99)).map((e) => e.userId))
        : null;
    let champion: { userId: string; displayName: string; teamName: string; appearance: CharacterAppearance } | null = null;
    if (t.status === "completed" && t.championUserId) {
      const { lineup } = await this.getTeamSetup(t.championUserId);
      const entry = entries.find((e) => e.userId === t.championUserId);
      champion = {
        userId: t.championUserId,
        displayName: people.find((p) => p.id === t.championUserId)?.displayName ?? "Champion",
        teamName: entry?.teamName ?? lineup.teamName,
        appearance: lineup.roster.shooters[0],
      };
    }
    return {
      tournament: t,
      champion,
      entries: entries.map((e) => ({ ...e, displayName: people.find((p) => p.id === e.userId)?.displayName ?? "Member" })),
      fixtures: fixtures.map((f) => ({
        ...f,
        slot1Name: people.find((p) => p.id === f.slot1UserId)?.displayName ?? null,
        slot2Name: people.find((p) => p.id === f.slot2UserId)?.displayName ?? null,
        mine: viewerId !== null && (f.slot1UserId === viewerId || f.slot2UserId === viewerId),
      })),
      standings,
      viewer: {
        isOrganiser: viewerId === t.organiserUserId,
        isEntrant: entries.some((e) => e.userId === viewerId),
      },
    };
  }

  async listTournaments(userId: string | null) {
    return this.store.listTournaments({ userId: userId ?? undefined, limit: 40 });
  }

  async cancelTournament(userId: string, tournamentId: string) {
    const t = await this.store.getTournament(tournamentId);
    if (!t) throw new PcError("not_found", "Tournament not found.", 404);
    if (t.organiserUserId !== userId) throw new PcError("forbidden", "Only the organiser can cancel.", 403);
    // Atomic + idempotent: the status change and the creation-fee refund happen in one transaction.
    return this.store.cancelTournament(tournamentId, userId);
  }

  /* ───────────────────────── completion + reconciliation ───────────────────────── */

  /** Idempotent. Called from the Arena completion hook AND from read paths so a missed hook is self-healing. */
  async finalizeFromRecord(record: ArenaMatchRecord): Promise<{ finalized: boolean; skipped: boolean }> {
    const engine = record.engine;
    if (record.gameType !== "penalty_clash" || !isShootoutEngine(engine) || engine.state.status !== "completed") {
      return { finalized: false, skipped: true };
    }
    const state = engine.state;
    const createdAt = record.createdAtMs ?? record.events[0]?.occurredAtMs ?? this.now();
    const result = await this.store.finalizeMatch(buildFinalizePayload(state, createdAt));
    if (state.links.roomId) {
      await this.store.updateRoom(state.links.roomId, { status: "completed" }, ["active"]);
    }
    if (state.links.tournamentId) await this.advanceTournament(state.links.tournamentId);
    return { finalized: result.finalized, skipped: false };
  }

  async ensureFinalized(matchId: string): Promise<{ finalized: boolean; skipped: boolean }> {
    const record = await this.deps.arena().getMatchRecord(matchId);
    if (!record) return { finalized: false, skipped: true };
    return this.finalizeFromRecord(record);
  }

  async advanceTournament(tournamentId: string): Promise<void> {
    const t = await this.store.getTournament(tournamentId);
    if (!t || t.status !== "in_progress") return;
    let fixtures = await this.store.listFixtures(tournamentId);
    for (const { key, patch } of advancementPatches(fixtures)) {
      await this.store.updateFixture(tournamentId, key, patch, ["pending", "ready"]);
    }
    fixtures = await this.store.listFixtures(tournamentId);
    const entries = await this.store.listEntries(tournamentId);
    const order = [...entries].sort((a, b) => (a.seed ?? 99) - (b.seed ?? 99)).map((e) => e.userId);
    const outcome = resolveOutcome(t.format, fixtures, order);
    if (outcome) {
      await this.store.completeTournament({ tournamentId, ...outcome });
    }
  }

  /* ───────────────────────── records ───────────────────────── */

  async records(userId: string) {
    const [stats, trophies, matches, career] = await Promise.all([
      this.store.listStats(userId),
      this.store.listTrophies(userId),
      this.store.listMatchesForUser(userId, 25),
      this.store.listCareerSessions(userId, 10),
    ]);
    return { stats, trophies, matches, career };
  }

  async trophyCabinet(userId: string) {
    return this.store.listTrophies(userId);
  }

  async leaderboard(metric: PcLeaderboardMetric) {
    return this.store.leaderboard(metric, 50);
  }

  /** Lightweight reference used by the match page to render team names and decide who may see what. */
  async matchAccess(matchId: string, userId: string | null) {
    const record = await this.deps.arena().getMatchRecord(matchId);
    if (!record || !isShootoutEngine(record.engine)) return null;
    const state = record.engine.state;
    const participant = userId !== null && (state.seats.home.userId === userId || state.seats.away.userId === userId);
    return { mode: state.mode as GameModeType, participant, status: record.status, state };
  }
}

function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
