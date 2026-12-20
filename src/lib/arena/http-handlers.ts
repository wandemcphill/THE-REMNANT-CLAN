import { NextResponse } from "next/server";
import type { ArenaEventEnvelope } from "@/lib/arena/events";
import type {
  ArenaCommandAction,
  OrchestratedEngineState,
} from "@/lib/arena/match-orchestrator";
import type { SpectatorViewMode, ViewerRole } from "@/lib/arena/projection";
import { hashInviteCode } from "@/lib/games/coin-pusher/match";
import {
  ArenaServerService,
  InMemoryArenaStore,
  type ArenaMatchLifecycleStatus,
  type ArenaMatchRecord,
} from "@/lib/arena/server-service";
import {
  SupabaseArenaStore,
  type SupabaseArenaDbClient,
} from "@/lib/arena/supabase-store";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { createSupabaseArenaPrizeLedger } from "@/lib/monetization/arena-prize-ledger";
import { roleMeetsPrivilege } from "@/lib/auth/api-role-gates";
import type { PrizeFundingRecord } from "@/lib/monetization/prize-funding";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

export interface ArenaRequestAuth {
  userId: string | null;
  isStaff: boolean;
}

export interface CreateArenaHttpHandlersOptions {
  service: ArenaServerService;
  resolveAuth: (req: Request) => Promise<ArenaRequestAuth>;
  /** Server-side entropy salt preventing clients from choosing their own RNG roll seeds. */
  serverRngSalt?: string;
  /** Trusted lookup; true means the tournament is not yet safely releasable for spoiler content. */
  resolveTournamentStillActive?: (tournamentId: string) => Promise<boolean>;
  now?: () => number;
}

const ARENA_ACTION_TYPES: Record<ArenaCommandAction["gameType"], readonly string[]> = {
  quiz_arena: ["submit_answer", "force_timeout"],
  quiz_game_show: [
    "start_turn_question",
    "eliminate_lowest",
    "submit_turn_answer",
    "press_buzzer",
    "submit_buzz_answer",
  ],
  penalty_clash: ["lock_choice", "resolve_round", "next_round", "substitute", "force_timeout", "forfeit"],
  dice_race: ["roll", "unlock_roll"],
  drop_zone: ["drop", "submit_answer", "ack_simulation", "release_computer", "join", "complete_match"],
  roll_and_drop: ["roll", "drop", "unlock_roll", "complete_match"],
  chase: ["submit_hot_seat", "submit_chaser", "advance_turn", "force_timeout", "forfeit"],
  // Property Tycoon is deliberately NOT dispatchable through the generic actions route: its
  // intents carry per-seat tokens, rate limits and ledger gates and go through /api/property-tycoon/*.
  property_tycoon: [],
};

/** Actor field the engine reads for each contestant command. */
const ACTOR_FIELD: Record<ArenaCommandAction["gameType"], "userId" | "playerId"> = {
  quiz_arena: "userId",
  quiz_game_show: "userId",
  penalty_clash: "userId",
  dice_race: "playerId",
  drop_zone: "playerId",
  roll_and_drop: "playerId",
  chase: "userId",
  property_tycoon: "userId",
};

const ARENA_GAME_TYPES = Object.keys(ARENA_ACTION_TYPES) as ArenaCommandAction["gameType"][];

/** Only own (gameType, type) pairs the engines understand are dispatchable. */
function isKnownArenaAction(action: unknown): action is ArenaCommandAction {
  if (typeof action !== "object" || action === null || Array.isArray(action)) return false;
  const { gameType, type } = action as { gameType?: unknown; type?: unknown };
  if (typeof gameType !== "string" || typeof type !== "string") return false;
  if (!ARENA_GAME_TYPES.includes(gameType as ArenaCommandAction["gameType"])) return false;
  return ARENA_ACTION_TYPES[gameType as ArenaCommandAction["gameType"]].includes(type);
}

/** Host/referee progression & scoring commands are strictly staff-only. */
function isHostOnlyArenaAction(action: ArenaCommandAction): boolean {
  if (action.gameType === "penalty_clash") {
    return action.type === "resolve_round" || action.type === "next_round";
  }
  if (action.gameType === "quiz_game_show") {
    return action.type === "start_turn_question" || action.type === "eliminate_lowest";
  }
  if (action.gameType === "dice_race") {
    return action.type === "unlock_roll";
  }
  if (action.gameType === "drop_zone") {
    return action.type === "complete_match";
  }
  if (action.gameType === "roll_and_drop") {
    return action.type === "unlock_roll" || action.type === "complete_match";
  }
  return false;
}

/**
 * Returns the single actor id a contestant command acts as. The other actor field must be absent,
 * so the engine can only ever read the field the caller was authorised against.
 */
function resolveContestantActor(
  action: ArenaCommandAction
): { ok: true; actorId: string } | { ok: false; error: string } {
  const field = ACTOR_FIELD[action.gameType];
  const other = field === "userId" ? "playerId" : "userId";
  if (Object.prototype.hasOwnProperty.call(action, other)) {
    return { ok: false, error: "Conflicting actor identifiers on action" };
  }
  const value = (action as unknown as Record<string, unknown>)[field];
  if (typeof value !== "string" || value.trim().length === 0) {
    return { ok: false, error: "Contestant action requires an actor" };
  }
  return { ok: true, actorId: value };
}

/** Explicit participant lookup per engine. Used only to decide contestant-view eligibility. */
/** Only tournament shootouts are public broadcasts; every other Penalty Clash mode is private to its players. */
export function isPrivatePenaltyShootout(engine: OrchestratedEngineState): boolean {
  return engine.gameType === "penalty_clash" && engine.format === "shootout" && engine.state.mode !== "tournament";
}

export function participantIdsForEngine(engine: OrchestratedEngineState): Set<string> {
  const ids = new Set<string>();
  switch (engine.gameType) {
    case "quiz_arena":
      engine.state.participantIds.forEach((id) => ids.add(id));
      break;
    case "quiz_game_show":
      engine.state.contestants.forEach((c) => ids.add(c.userId));
      break;
    case "penalty_clash":
      if (engine.format === "shootout") {
        for (const seat of [engine.state.seats.home, engine.state.seats.away]) {
          if (seat.userId) ids.add(seat.userId);
        }
      } else {
        ids.add(engine.state.shooterId);
        ids.add(engine.state.keeperId);
      }
      break;
    case "dice_race":
    case "roll_and_drop":
      engine.state.playerIds.forEach((id) => ids.add(id));
      break;
    case "drop_zone":
      engine.state.seats.forEach((seat) => {
        if (!seat.isComputer) ids.add(seat.playerId);
      });
      break;
    case "chase":
      engine.state.participantIds.forEach((id) => ids.add(id));
      break;
    case "property_tycoon":
      engine.state.players.forEach((p) => ids.add(p.id));
      break;
  }
  return ids;
}

function privateDropZoneDenied(engine: OrchestratedEngineState, auth: ArenaRequestAuth, invite: string): boolean {
  if (engine.gameType !== "drop_zone" || engine.state.mode !== "private") return false;
  if (auth.isStaff) return false;
  if (auth.userId && participantIdsForEngine(engine).has(auth.userId)) return false;
  const expected = engine.state.inviteCodeHash;
  return !invite || !expected || hashInviteCode(invite) !== expected;
}

function hardenActionRngSeed(
  action: ArenaCommandAction,
  matchId: string,
  clientActionId: string,
  salt: string
): ArenaCommandAction {
  if (
    (action.gameType === "dice_race" || action.gameType === "roll_and_drop") &&
    action.type === "roll"
  ) {
    return {
      ...action,
      seed: `${salt}:${matchId}:${action.playerId}:${clientActionId}`,
    };
  }
  return action;
}

/**
 * Pure Web Request -> Response handlers for the Universal Live Arena HTTP API.
 * Enforces staff authorization on match registration & host resolution, contestant actor
 * identity binding (preventing cross-player spoofing), server-hardened dice RNG seeds,
 * prize-funding truth gates, and dual-mode (`full_broadcast` / `low_data`) snapshots.
 */
export function createArenaHttpHandlers(opts: CreateArenaHttpHandlersOptions) {
  const now = opts.now ?? (() => Date.now());
  // Competitive dice rolls must fail closed if the deployment has no private RNG secret.
  // A public fallback would let contestants predict outcomes from client-controlled action IDs.
  const salt = opts.serverRngSalt ?? process.env.TRC_ARENA_RNG_SALT;

  return {
    async listMatches(req: Request): Promise<Response> {
      const url = new URL(req.url);
      const rawStatus = url.searchParams.get("status");
      const allowedStatuses: ArenaMatchLifecycleStatus[] = [
        "scheduled",
        "live",
        "completed",
        "cancelled",
      ];
      const status =
        rawStatus && allowedStatuses.includes(rawStatus as ArenaMatchLifecycleStatus)
          ? (rawStatus as ArenaMatchLifecycleStatus)
          : undefined;
      const limitRaw = Number(url.searchParams.get("limit") ?? "20");
      const limit = Number.isInteger(limitRaw) && limitRaw > 0 ? Math.min(50, limitRaw) : 20;

      try {
        const listed = await opts.service.listMatches({ status, limit });
        // Hide non-broadcast Penalty Clash shootouts (practice/computer/career/private rooms) from the public lobby.
        const matches: typeof listed = [];
        for (const m of listed) {
          if (m.gameType === "penalty_clash") {
            const rec = await opts.service.getMatchRecord(m.matchId);
            if (rec && isPrivatePenaltyShootout(rec.engine)) continue;
          }
          if (m.gameType === "drop_zone") {
            const rec = await opts.service.getMatchRecord(m.matchId);
            if (rec?.engine.gameType === "drop_zone" && rec.engine.state.mode === "private") continue;
          }
          matches.push(m);
        }
        return NextResponse.json({ ok: true, matches });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to list matches";
        return NextResponse.json({ error: message }, { status: 500 });
      }
    },

    async createMatch(req: Request): Promise<Response> {
      const auth = await opts.resolveAuth(req);
      if (!auth.userId) {
        return NextResponse.json({ error: "Authentication required" }, { status: 401 });
      }
      if (!auth.isStaff) {
        return NextResponse.json({ error: "Staff permission required" }, { status: 403 });
      }

      let body: {
        matchId?: string;
        tournamentId?: string;
        status?: ArenaMatchLifecycleStatus;
        broadcastDelayMs?: number;
        initialEngine?: OrchestratedEngineState;
        initialEvents?: ArenaEventEnvelope[];
        prizeFunding?: PrizeFundingRecord | null;
      };
      try {
        body = (await req.json()) as typeof body;
      } catch {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
      }

      if (!body.matchId?.trim() || !body.initialEngine) {
        return NextResponse.json(
          { error: "matchId and initialEngine are required" },
          { status: 400 }
        );
      }

      try {
        const record = await opts.service.registerMatch({
          matchId: body.matchId.trim(),
          tournamentId: body.tournamentId,
          status: body.status,
          broadcastDelayMs: body.broadcastDelayMs,
          initialEngine: body.initialEngine,
          initialEvents: body.initialEvents,
          prizeFunding: body.prizeFunding ?? null,
        });
        return NextResponse.json(
          {
            ok: true,
            matchId: record.matchId,
            gameType: record.gameType,
            status: record.status,
            broadcastDelayMs: record.broadcastDelayMs,
          },
          { status: 201 }
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to register match";
        const status = /unreconciled|Prize pool/i.test(message) ? 409 : 400;
        return NextResponse.json({ error: message }, { status });
      }
    },

    async dispatchAction(req: Request, matchId: string): Promise<Response> {
      const auth = await opts.resolveAuth(req);
      if (!auth.userId) {
        return NextResponse.json({ error: "Authentication required" }, { status: 401 });
      }

      let body: {
        clientActionId?: string;
        lowDataMode?: boolean;
        action?: ArenaCommandAction;
      };
      try {
        body = (await req.json()) as typeof body;
      } catch {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
      }

      if (!body.clientActionId?.trim() || !body.action) {
        return NextResponse.json(
          { error: "clientActionId and action are required" },
          { status: 400 }
        );
      }

      if (!isKnownArenaAction(body.action)) {
        return NextResponse.json(
          { error: "Unsupported action for this game" },
          { status: 400 }
        );
      }

      // Host/referee commands require staff privilege regardless of any actor fields supplied,
      // except self-running `penalty_clash` (`autoResolve: true`) where match participants can
      // advance to the next kick after a round reveal.
      if (isHostOnlyArenaAction(body.action)) {
        if (!auth.isStaff) {
          let allowedSelfRunPenalty = false;
          if (body.action.gameType === "penalty_clash" && body.action.type === "next_round") {
            const matchRecord = await opts.service.getMatchRecord(matchId);
            if (
              matchRecord &&
              matchRecord.engine.gameType === "penalty_clash" &&
              matchRecord.engine.format !== "shootout" &&
              matchRecord.engine.autoResolve &&
              participantIdsForEngine(matchRecord.engine).has(auth.userId)
            ) {
              allowedSelfRunPenalty = true;
            }
          }
          if (!allowedSelfRunPenalty) {
            return NextResponse.json(
              { error: "Staff permission required for match resolution actions" },
              { status: 403 }
            );
          }
        }
      } else {
        const actor = resolveContestantActor(body.action);
        if (!actor.ok) {
          return NextResponse.json({ error: actor.error }, { status: 400 });
        }
        if (actor.actorId !== auth.userId && !auth.isStaff) {
          return NextResponse.json(
            { error: "Cannot submit competitive actions on behalf of another participant" },
            { status: 403 }
          );
        }
        if (
          body.action.gameType === "drop_zone" &&
          body.action.type !== "join" &&
          !auth.isStaff
        ) {
          const dropRecord = await opts.service.getMatchRecord(matchId);
          if (!dropRecord) {
            return NextResponse.json({ error: `Arena match ${matchId} not found` }, { status: 404 });
          }
          if (!participantIdsForEngine(dropRecord.engine).has(auth.userId ?? "")) {
            return NextResponse.json(
              { error: "Spectators cannot control Drop Zone" },
              { status: 403 }
            );
          }
        }
        // Penalty Clash shootouts carry HIDDEN simultaneous picks: nobody, staff included, may lock,
        // substitute or forfeit on behalf of another member.
        if (body.action.gameType === "penalty_clash" && actor.actorId !== auth.userId) {
          const pcRecord = await opts.service.getMatchRecord(matchId);
          if (pcRecord?.engine.gameType === "penalty_clash" && pcRecord.engine.format === "shootout") {
            return NextResponse.json(
              { error: "Penalty Clash picks can only be submitted by the participant themselves" },
              { status: 403 }
            );
          }
        }
        // Restrict force_timeout strictly to staff or actual participants of this match.
        if (
          (body.action.gameType === "quiz_arena" ||
            body.action.gameType === "chase" ||
            body.action.gameType === "penalty_clash") &&
          body.action.type === "force_timeout" &&
          !auth.isStaff
        ) {
          const matchRecord = await opts.service.getMatchRecord(matchId);
          if (!matchRecord) {
            return NextResponse.json({ error: `Arena match ${matchId} not found` }, { status: 404 });
          }
          if (!participantIdsForEngine(matchRecord.engine).has(auth.userId)) {
            return NextResponse.json(
              { error: "Only staff or match participants can force round timeout" },
              { status: 403 }
            );
          }
        }
      }

      const needsServerSeed =
        (body.action.gameType === "dice_race" ||
          body.action.gameType === "roll_and_drop") &&
        body.action.type === "roll";
      if (needsServerSeed && !salt?.trim()) {
        return NextResponse.json(
          { error: "Competitive dice rolls are temporarily unavailable: server RNG secret is not configured." },
          { status: 503 }
        );
      }

      const safeAction = hardenActionRngSeed(
        body.action,
        matchId,
        body.clientActionId.trim(),
        salt ?? ""
      );

      try {
        const result = await opts.service.dispatchCommand({
          matchId,
          clientActionId: body.clientActionId.trim(),
          occurredAtMs: now(),
          action: safeAction,
          lowDataMode: Boolean(body.lowDataMode),
        });
        return NextResponse.json({
          ok: true,
          deduplicated: result.deduplicated,
          highestSeq: result.highestSeq,
          status: result.status,
          emittedEventCount: result.emittedEvents.length,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Action dispatch failed";
        const status = /not found/i.test(message) ? 404 : /changed concurrently|stale state/i.test(message) ? 409 : 400;
        return NextResponse.json({ error: message }, { status });
      }
    },

    async getSnapshot(req: Request, matchId: string): Promise<Response> {
      const auth = await opts.resolveAuth(req);
      const url = new URL(req.url);
      const mode: SpectatorViewMode =
        url.searchParams.get("mode") === "low_data" ? "low_data" : "full_broadcast";
      const lastAckRaw = Number(url.searchParams.get("lastAckSeq") ?? "0");
      const lastAckSeq =
        Number.isInteger(lastAckRaw) && lastAckRaw >= 0 ? lastAckRaw : 0;

      const requestedRole = url.searchParams.get("role");
      let viewerRole: ViewerRole = "spectator";
      let isParticipant = false;

      try {
        // Resolve participant membership server-side whenever a user is signed in.
        // Crucially, even staff who are competing in a match are downgraded from `host`
        // to `contestant` so they can never view unrevealed answers or upcoming questions.
        const snapshotRecord = await opts.service.getMatchRecord(matchId);
        if (auth.userId && snapshotRecord) {
          isParticipant = participantIdsForEngine(snapshotRecord.engine).has(auth.userId);
        }
        // Practice, computer, career and private-room Penalty Clash shootouts are not public broadcasts.
        if (
          snapshotRecord &&
          isPrivatePenaltyShootout(snapshotRecord.engine) &&
          !isParticipant &&
          !auth.isStaff
        ) {
          return NextResponse.json({ error: "This Penalty Clash match is private." }, { status: 403 });
        }
        if (
          snapshotRecord &&
          privateDropZoneDenied(snapshotRecord.engine, auth, url.searchParams.get("invite") ?? "")
        ) {
          return NextResponse.json({ error: "This Drop Zone room is private." }, { status: 403 });
        }
        if (requestedRole === "host" && auth.isStaff) {
          viewerRole = isParticipant ? "contestant" : "host";
        } else if (requestedRole === "contestant" && isParticipant) {
          viewerRole = "contestant";
        }
        const sync = await opts.service.getViewerSnapshot({
          matchId,
          lastAckSeq,
          nowMs: now(),
          mode,
          viewerRole,
          viewerUserId: auth.userId ?? undefined,
        });
        return NextResponse.json({
          ok: true,
          ...sync,
          resolvedViewerRole: viewerRole,
          isParticipant,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to load snapshot";
        const status = /not found/i.test(message) ? 404 : /changed concurrently|stale state/i.test(message) ? 409 : 400;
        return NextResponse.json({ error: message }, { status });
      }
    },

    async startMatch(req: Request, matchId: string): Promise<Response> {
      const auth = await opts.resolveAuth(req);
      if (!auth.userId) {
        return NextResponse.json({ error: "Authentication required" }, { status: 401 });
      }
      if (!auth.isStaff) {
        return NextResponse.json(
          { error: "Staff permission required to start scheduled matches" },
          { status: 403 }
        );
      }

      let body: { clientActionId?: string } = {};
      const raw = await req.text();
      if (raw.trim()) {
        try {
          body = JSON.parse(raw) as typeof body;
        } catch {
          return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
        }
      }

      try {
        const result = await opts.service.startMatch({
          matchId,
          clientActionId: body.clientActionId?.trim() || `start:${matchId}:${auth.userId}`,
          occurredAtMs: now(),
        });
        return NextResponse.json({
          ok: true,
          matchId: result.matchId,
          status: result.status,
          alreadyLive: result.alreadyLive,
          startedNow: result.startedNow,
          highestSeq: result.highestSeq,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to start match";
        const status = /not found/i.test(message)
          ? 404
          : /changed concurrently|stale state/i.test(message)
            ? 409
            : 400;
        return NextResponse.json({ error: message }, { status });
      }
    },

    async cancelMatch(req: Request, matchId: string): Promise<Response> {
      const auth = await opts.resolveAuth(req);
      if (!auth.userId) {
        return NextResponse.json({ error: "Authentication required" }, { status: 401 });
      }

      let body: { reason?: string; clientActionId?: string } = {};
      const raw = await req.text();
      if (raw.trim()) {
        try {
          body = JSON.parse(raw) as typeof body;
        } catch {
          return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
        }
      }

      try {
        const record = await opts.service.getMatchRecord(matchId);
        if (!record) {
          return NextResponse.json({ error: `Arena match ${matchId} not found` }, { status: 404 });
        }

        const isParticipant = participantIdsForEngine(record.engine).has(auth.userId);
        if (!auth.isStaff && !isParticipant) {
          return NextResponse.json(
            { error: "Only staff or match participants can cancel this match" },
            { status: 403 }
          );
        }
        // A competitor must not be able to void a shootout they are losing; leaving is a forfeit.
        if (!auth.isStaff && record.engine.gameType === "penalty_clash" && record.engine.format === "shootout") {
          return NextResponse.json(
            { error: "Penalty Clash matches cannot be cancelled. Use forfeit to leave a match." },
            { status: 403 }
          );
        }

        const reason =
          typeof body.reason === "string" && body.reason.trim()
            ? body.reason.trim()
            : auth.isStaff
              ? "staff_cancelled"
              : "participant_abandoned";
        const clientActionId =
          typeof body.clientActionId === "string" && body.clientActionId.trim()
            ? body.clientActionId.trim()
            : `cancel:${matchId}:${auth.userId}`;

        const result = await opts.service.cancelMatch({
          matchId,
          reason,
          clientActionId,
          occurredAtMs: now(),
        });

        return NextResponse.json({
          ok: true,
          matchId: result.matchId,
          status: result.status,
          alreadyTerminal: result.alreadyTerminal,
          cancelledNow: result.cancelledNow,
          highestSeq: result.highestSeq,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to cancel match";
        const status = /not found/i.test(message)
          ? 404
          : /changed concurrently|stale state/i.test(message)
            ? 409
            : /payout has been posted/i.test(message)
              ? 409
              : 400;
        return NextResponse.json({ error: message }, { status });
      }
    },

    async getReplay(req: Request, matchId: string): Promise<Response> {
      const auth = await opts.resolveAuth(req);
      const url = new URL(req.url);
      const mode: SpectatorViewMode =
        url.searchParams.get("mode") === "low_data" ? "low_data" : "full_broadcast";
      try {
        // The match record and tournament status are read server-side. The public query
        // parameter is deliberately ignored; missing/erroring status lookups fail closed.
        const match = await opts.service.getMatchRecord(matchId);
        if (!match) {
          return NextResponse.json({ error: `Arena match ${matchId} not found` }, { status: 404 });
        }
        if (privateDropZoneDenied(match.engine, auth, url.searchParams.get("invite") ?? "")) {
          return NextResponse.json({ error: "This Drop Zone room is private." }, { status: 403 });
        }

        let tournamentStillActive = false;
        if (match.tournamentId) {
          tournamentStillActive = true;
          if (opts.resolveTournamentStillActive) {
            try {
              tournamentStillActive = await opts.resolveTournamentStillActive(match.tournamentId);
            } catch {
              tournamentStillActive = true;
            }
          }
        }

        const replay = await opts.service.getFairReplay({
          matchId,
          mode,
          tournamentStillActive,
          nowMs: now(),
        });
        return NextResponse.json({ ok: true, ...replay });
      } catch (err) {
        const message = err instanceof Error ? err.message : "Failed to load replay";
        const status = /not found/i.test(message) ? 404 : /changed concurrently|stale state/i.test(message) ? 409 : 400;
        return NextResponse.json({ error: message }, { status });
      }
    },
  };
}

/**
 * Route handlers are compiled into separate server bundles. A module-level variable
 * would give each route its own match list, so a table created on one route would
 * 404 on the snapshot route. The process object is shared by every bundle.
 */
const arenaRuntimeGlobal = globalThis as typeof globalThis & {
  __trcArenaRehearsalService?: ArenaServerService;
  __trcArenaPersistentService?: ArenaServerService;
};

/**
 * Production must never silently fall back to process memory: serverless instances do not
 * share memory, so doing so would create divergent match histories and lost actions.
 * Rehearsal mode is explicitly opt-in and is forbidden in production.
 */
export function arenaStorageUnavailableResponse(err: unknown): Response {
  return NextResponse.json(
    {
      ok: false,
      storageConfigured: false,
      error: err instanceof Error ? err.message : "Arena storage is not configured",
    },
    { status: 503 }
  );
}

/**
 * Product completion hooks. Penalty Clash persists statistics, fixtures and trophies when its match completes.
 * Loaded lazily to avoid a module cycle (the Penalty Clash runtime itself resolves this service).
 */
const arenaProductHooks = {
  onMatchCompleted: async (record: ArenaMatchRecord): Promise<void> => {
    if (record.gameType !== "penalty_clash") return;
    const mod = await import("@/lib/penalty-clash/runtime");
    await mod.penaltyClashOnMatchCompleted(record);
  },
};

export function getRuntimeArenaService(): ArenaServerService {
  if (process.env.TRC_ARENA_DB_ENABLED === "1") {
    const svcClient = createServiceRoleClient();
    if (!svcClient) {
      throw new Error("Arena persistence is enabled but Supabase service-role configuration is missing.");
    }
    if (!arenaRuntimeGlobal.__trcArenaPersistentService) {
      arenaRuntimeGlobal.__trcArenaPersistentService = new ArenaServerService(
        new SupabaseArenaStore(svcClient as unknown as SupabaseArenaDbClient),
        createSupabaseArenaPrizeLedger(svcClient as unknown as SupabaseArenaDbClient),
        arenaProductHooks
      );
    }
    return arenaRuntimeGlobal.__trcArenaPersistentService;
  }

  if (process.env.TRC_ARENA_REHEARSAL_MODE === "1" && process.env.NODE_ENV !== "production") {
    if (!arenaRuntimeGlobal.__trcArenaRehearsalService) {
      arenaRuntimeGlobal.__trcArenaRehearsalService = new ArenaServerService(
        new InMemoryArenaStore(),
        null,
        arenaProductHooks
      );
    }
    return arenaRuntimeGlobal.__trcArenaRehearsalService;
  }

  throw new Error(
    "Arena storage is not configured. Apply the reviewed Arena schema and set TRC_ARENA_DB_ENABLED=1, or explicitly enable local-only TRC_ARENA_REHEARSAL_MODE=1."
  );
}

export async function resolveNextRequestArenaAuth(): Promise<ArenaRequestAuth> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { userId: null, isStaff: false };
  }
  const { data: me } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();
  return {
    userId: user.id,
    isStaff: roleMeetsPrivilege((me as Pick<Profile, "role"> | null)?.role, "clan_admin"),
  };
}
