import type { MatchSnapshot } from "../match-service";
import type { ActResponse, ApiFailure, ClientAction, LudoApi, MatchViewResponse } from "./api";
import { stripIdentity, type GameActionRequest, type HostMessageType, type UiRequestKind } from "./bridge-host";

/**
 * Orchestrates one browser's participation in an ONLINE match: polls the viewer-specific snapshot, relays the
 * Godot client's intents to the server with the seat token the HOST holds, and maps Godot UI requests onto
 * navigation and the existing room / queue routes.
 *
 * Transport is HTTP polling (what the server exposes and what works on the single Render web service).
 *
 * Security notes
 *  - the actor is never sent: the server resolves it from the Supabase session cookie
 *  - the seat token is kept here and attached as a header; it is never passed into the iframe
 *  - user ids, the seat token and (after a match) the dice seed are removed before anything reaches Godot
 *  - a server rejection is surfaced to Godot as ACTION_RESULT; the game never assumes success
 */

export type SessionPhase = "connecting" | "live" | "reconnecting" | "error" | "ended";

export interface SessionStatus {
  phase: SessionPhase;
  role: "player" | "spectator" | null;
  message: string;
  completed: boolean;
}

type Api = Pick<LudoApi, "match" | "reconnect" | "heartbeat" | "disconnect" | "act" | "roomAction" | "queueJoin">;

export interface GameSessionDeps {
  matchId: string;
  api: Api;
  /** Sends a message to the Godot iframe (the bridge host). */
  send: (type: HostMessageType, data: unknown) => boolean;
  navigate: (href: string) => void;
  onStatus: (s: SessionStatus) => void;
  lowData?: () => boolean;
  isHidden?: () => boolean;
  setTimeoutFn?: (fn: () => void, ms: number) => unknown;
  clearTimeoutFn?: (h: unknown) => void;
}

const SNAPSHOT_MS = 1500;
const SNAPSHOT_LOW_MS = 3000;
const SNAPSHOT_HIDDEN_MS = 6000;
const HEARTBEAT_MS = 15000;
const MAX_BACKOFF_MS = 10000;
const TERMINAL = ["completed", "cancelled", "abandoned"];

/** What Godot receives: no user ids, no seat token, no dice seed, no winner identity. */
export function sanitizeSnapshot(snapshot: MatchSnapshot): Record<string, unknown> {
  const cleaned = stripIdentity(snapshot) as Record<string, unknown>;
  cleaned.winnerUserId = null;
  if (cleaned.result && typeof cleaned.result === "object") {
    const { diceSeed: _seed, winnerUserId: _winner, ...rest } = cleaned.result as Record<string, unknown>;
    void _seed;
    void _winner;
    cleaned.result = rest;
  }
  return cleaned;
}

/** Maps equipped loadouts (keyed by user id) onto seat colours, so Godot never sees user ids. */
export function seatThemesFor(snapshot: MatchSnapshot, loadouts: Record<string, Record<string, string>>): Record<string, Record<string, string>> {
  const out: Record<string, Record<string, string>> = {};
  for (const p of snapshot.players) {
    if (p.userId && loadouts[p.userId]) out[String(p.color)] = loadouts[p.userId];
  }
  return out;
}

function toClientAction(req: GameActionRequest): ClientAction | null {
  switch (req.type) {
    case "REQUEST_ROLL":
      return { type: "roll" };
    case "RESIGN":
      return { type: "resign" };
    case "SELECT_MOVE": {
      const tokenIndex = Number(req.payload.tokenIndex);
      const dieIndex = Number(req.payload.dieIndex);
      if (!Number.isInteger(tokenIndex) || !Number.isInteger(dieIndex)) return null;
      return { type: "move", tokenIndex, dieIndex };
    }
    default:
      return null;
  }
}

export class LudoGameSession {
  private seatToken: string | null = null;
  private role: "player" | "spectator" | null = null;
  private lastSeq: number | null = null;
  private lastKey = "";
  private loadouts: Record<string, Record<string, string>> = {};
  private themes: MatchViewResponse["themes"] = [];
  private last: MatchSnapshot | null = null;
  private snapshotErrors = 0;
  private timers = new Set<unknown>();
  private stopped = false;
  private completed = false;
  private status: SessionStatus = { phase: "connecting", role: null, message: "Connecting to the match...", completed: false };

  constructor(private readonly deps: GameSessionDeps) {}

  private setT(fn: () => void, ms: number) {
    const h = (this.deps.setTimeoutFn ?? ((f, m) => setTimeout(f, m)))(fn, ms);
    this.timers.add(h);
    return h;
  }

  private emitStatus(patch: Partial<SessionStatus>) {
    this.status = { ...this.status, ...patch, role: this.role, completed: this.completed };
    this.deps.onStatus(this.status);
  }

  get currentStatus(): SessionStatus {
    return this.status;
  }

  /** Called once the Godot iframe completed its handshake (and again if the frame reloads). */
  onGameReady(): void {
    this.lastSeq = null;
    this.lastKey = "";
    void this.pollSnapshot(true);
  }

  async start(): Promise<void> {
    this.stopped = false;
    await this.pollSnapshot(false);
    if (this.stopped || this.status.phase === "error") return;
    this.loop(() => this.pollSnapshot(false), () => this.snapshotDelay());
    if (this.role === "player") this.loop(() => this.heartbeat(), () => HEARTBEAT_MS);
  }

  stop(): void {
    this.stopped = true;
    for (const h of this.timers) (this.deps.clearTimeoutFn ?? ((x) => clearTimeout(x as ReturnType<typeof setTimeout>)))(h);
    this.timers.clear();
    // Leaving the page starts the server's reconnect grace timer sooner. It is not a forfeit.
    if (this.role === "player" && !this.completed) void this.deps.api.disconnect(this.deps.matchId);
  }

  private loop(task: () => Promise<void>, delay: () => number) {
    const run = async () => {
      if (this.stopped) return;
      try {
        await task();
      } catch {
        // a failed tick must never kill the loop
      }
      if (!this.stopped) this.setT(run, delay());
    };
    this.setT(run, delay());
  }

  private snapshotDelay(): number {
    if (this.completed) return SNAPSHOT_HIDDEN_MS * 2;
    const base = this.deps.isHidden?.() ? SNAPSHOT_HIDDEN_MS : this.deps.lowData?.() ? SNAPSHOT_LOW_MS : SNAPSHOT_MS;
    return Math.min(MAX_BACKOFF_MS, base * 2 ** Math.min(this.snapshotErrors, 3));
  }

  private describe(f: ApiFailure, fallback: string): string {
    if (f.status === 401) return "Sign in to play.";
    if (f.status === 403) return "You are not part of this match.";
    if (f.status === 429) return "Too many requests. Slowing down...";
    if (f.status === 503) return "Ludo is not available right now.";
    if (f.status === 0) return "You appear to be offline. Retrying...";
    return f.error || fallback;
  }

  private seatInflight: Promise<boolean> | null = null;

  /** Single-flight: a reconnect revokes the previous token, so two concurrent calls would race each other. */
  private acquireSeat(): Promise<boolean> {
    this.seatInflight ??= this.doAcquireSeat().finally(() => {
      this.seatInflight = null;
    });
    return this.seatInflight;
  }

  private async doAcquireSeat(): Promise<boolean> {
    const res = await this.deps.api.reconnect(this.deps.matchId);
    if (!res.ok) {
      this.seatToken = null;
      this.emitStatus({ message: this.describe(res, "Could not rejoin your seat.") });
      return false;
    }
    this.seatToken = res.token;
    return true;
  }

  /* ───────────────────────────── polling ───────────────────────────── */

  private chain: Promise<void> = Promise.resolve();

  /** Polls and actions are serialised so a post-action poll can never interleave with the timer poll. */
  pollSnapshot(force: boolean): Promise<void> {
    this.chain = this.chain.then(() => this.doPollSnapshot(force)).catch(() => undefined);
    return this.chain;
  }

  private push(snapshot: MatchSnapshot, events: unknown[], resync: boolean, force: boolean) {
    const key = `${snapshot.stateVersion}|${snapshot.state.actionSeq}|${snapshot.status}|${snapshot.players.map((p) => `${p.connected ? 1 : 0}${p.forfeited ? 1 : 0}`).join("")}`;
    this.last = snapshot;
    if (!force && key === this.lastKey) return;
    this.lastKey = key;
    this.deps.send("MATCH_SNAPSHOT", {
      snapshot: sanitizeSnapshot(snapshot),
      events: events.map((e) => stripIdentity(e)),
      resync,
      themes: this.themes,
      seatThemes: seatThemesFor(snapshot, this.loadouts),
    });
  }

  private afterState(snapshot: MatchSnapshot) {
    this.lastSeq = snapshot.state.actionSeq;
    const done = TERMINAL.includes(snapshot.status) || snapshot.state.phase === "game_over";
    if (done && !this.completed) {
      this.completed = true;
      this.emitStatus({ phase: "ended", message: snapshot.status === "completed" ? "The match is over." : "The match was closed." });
    } else if (!done && this.status.phase !== "live") {
      this.emitStatus({ phase: "live", message: this.role === "player" ? "You are seated." : "You are spectating." });
    }
  }

  private async doPollSnapshot(force: boolean): Promise<void> {
    if (this.stopped) return;
    const res = await this.deps.api.match(this.deps.matchId, this.lastSeq);
    if (!res.ok) {
      this.snapshotErrors += 1;
      if (res.status === 404 || res.status === 403) {
        this.emitStatus({ phase: "error", message: this.describe(res, "This match is not available.") });
        this.stop();
        return;
      }
      this.emitStatus({ phase: "reconnecting", message: this.describe(res, "Connection lost. Reconnecting...") });
      return;
    }
    this.snapshotErrors = 0;
    this.loadouts = res.loadouts ?? this.loadouts;
    this.themes = res.themes ?? this.themes;
    const nextRole = res.snapshot.yourSeat !== null ? "player" : "spectator";
    if (nextRole !== this.role) {
      this.role = nextRole;
      if (nextRole === "player" && !this.seatToken && !TERMINAL.includes(res.snapshot.status)) await this.acquireSeat();
    }
    this.push(res.snapshot, res.events, res.resync || this.lastSeq === null, force);
    this.afterState(res.snapshot);
  }

  private async heartbeat(): Promise<void> {
    if (this.role === "player" && !this.completed) await this.deps.api.heartbeat(this.deps.matchId);
  }

  /* ───────────────────────────── intents ───────────────────────────── */

  handleGameAction(req: GameActionRequest): Promise<void> {
    const run = this.chain.then(() => this.doGameAction(req)).catch(() => undefined);
    this.chain = run;
    return run;
  }

  private result(req: GameActionRequest, ok: boolean, message: string, code?: string) {
    this.deps.send("ACTION_RESULT", { ok, message, code: code ?? null, clientActionId: req.clientActionId, type: req.type });
  }

  private async doGameAction(req: GameActionRequest): Promise<void> {
    if (this.role !== "player") return void this.result(req, false, "Spectators cannot take game actions.", "NOT_A_PLAYER");
    const action = toClientAction(req);
    if (!action) return void this.result(req, false, "That move was not understood.", "BAD_ACTION");
    if (!this.seatToken && !(await this.acquireSeat())) return void this.result(req, false, "Your seat could not be verified. Try reconnecting.", "NO_SEAT");
    const expectedSeq = typeof req.payload.expectedSeq === "number" ? req.payload.expectedSeq : undefined;
    const body = { clientActionId: req.clientActionId, action, expectedSeq };

    let res = await this.deps.api.act(this.deps.matchId, body, this.seatToken);
    // An expired/revoked token (e.g. a second tab reconnected) is refreshed exactly once, then the action retried
    // with the SAME clientActionId, so the server can never apply it twice.
    if (!res.ok && res.status === 401 && (await this.acquireSeat())) {
      res = await this.deps.api.act(this.deps.matchId, body, this.seatToken);
    }
    if (!res.ok) {
      this.result(req, false, this.describe(res, "That action was not accepted."), res.code);
      if (res.code === "STALE_STATE" || res.code === "CONFLICT") await this.doPollSnapshot(true);
      return;
    }
    const ok = res as { ok: true } & ActResponse;
    this.push(ok.snapshot, ok.events, ok.resync, true);
    this.afterState(ok.snapshot);
    this.result(req, true, "ok");
  }

  /* ───────────────────────────── UI requests ───────────────────────────── */

  private leaveTarget(): string {
    const s = this.last;
    if (s?.roomId) return `/ludo/room/${encodeURIComponent(s.roomId)}`;
    if (s?.tournamentId) return `/ludo/tournament/${encodeURIComponent(s.tournamentId)}`;
    return "/ludo";
  }

  async handleUiRequest(kind: UiRequestKind, payload: Record<string, unknown>): Promise<void> {
    switch (kind) {
      case "LEAVE_MATCH": {
        // Leaving the page is not a forfeit. Forfeiting is an explicit RESIGN intent.
        if (payload.destination === "themes") return this.deps.navigate("/ludo?tab=themes");
        return this.deps.navigate(this.leaveTarget());
      }
      case "REQUEST_SNAPSHOT":
        this.lastSeq = null;
        await this.pollSnapshot(true);
        return;
      case "HEARTBEAT":
        await this.heartbeat();
        return;
      case "REMATCH":
        return this.rematch();
      case "SETTINGS_CHANGED":
        return; // persisted by the React shell; nothing server-side
    }
  }

  private async rematch(): Promise<void> {
    const s = this.last;
    if (!s) return;
    if (s.roomId) {
      // Only the host can start a rematch; for everyone else this simply returns to the room.
      await this.deps.api.roomAction(s.roomId, "rematch");
      return this.deps.navigate(`/ludo/room/${encodeURIComponent(s.roomId)}`);
    }
    if (s.tournamentId) return this.deps.navigate(`/ludo/tournament/${encodeURIComponent(s.tournamentId)}`);
    await this.deps.api.queueJoin(s.rulesetId, s.players.length);
    this.deps.navigate("/ludo?tab=quick");
  }
}
