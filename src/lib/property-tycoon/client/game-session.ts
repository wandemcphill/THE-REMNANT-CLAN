import type { TycoonSnapshot } from "@/lib/games/property-tycoon/types";
import type { ChatChannel, ChatMessage } from "../chat";
import type { TournamentView } from "../tournament-service";
import type { PublicRoomView } from "../types";
import { TycoonApi, type ApiFailure, type SeatSessionInfo } from "./api";
import type { GameActionRequest, HostMessageType, UiRequestKind } from "./bridge-host";

/**
 * Orchestrates one browser's participation in a match: polls the viewer-specific snapshot, relays
 * Godot's intents to the server with the seat token the HOST holds, and maps Godot UI requests onto
 * the existing room/chat/tournament/top-up routes.
 *
 * Transport is HTTP polling (not websockets): that is what the server exposes and what works on the
 * single Render web service. Realtime gift cues arrive from the existing Supabase gift channel.
 *
 * Security notes
 *  - the actor is never sent: the server resolves it from the Supabase session cookie
 *  - the seat token is kept here and attached as a header; it is never passed into the iframe
 *  - a server rejection is surfaced to Godot as ACTION_RESULT; the game never assumes success
 */

export type SessionPhase = "connecting" | "live" | "reconnecting" | "error" | "ended";

export interface SessionStatus {
  phase: SessionPhase;
  role: "player" | "spectator" | null;
  message: string;
  presence: { players: number; spectators: number } | null;
  completed: boolean;
}

export interface GameSessionDeps {
  matchId: string;
  api: TycoonApi;
  /** Sends a message to the Godot iframe (the bridge host). */
  send: (type: HostMessageType, data: unknown) => boolean;
  navigate: (href: string) => void;
  onStatus: (s: SessionStatus) => void;
  realValueEnabled: boolean;
  lowData?: () => boolean;
  isHidden?: () => boolean;
  setTimeoutFn?: (fn: () => void, ms: number) => unknown;
  clearTimeoutFn?: (h: unknown) => void;
  now?: () => number;
}

const SNAPSHOT_MS = 1500;
const SNAPSHOT_LOW_MS = 3000;
const SNAPSHOT_HIDDEN_MS = 6000;
const CHAT_MS = 5000;
const ROOM_MS = 15000;
const HEARTBEAT_MS = 15000;
const MAX_BACKOFF_MS = 10000;
const MAX_EVENTS_PER_PUSH = 40;

function requestId(): string {
  const a = new Uint8Array(12);
  globalThis.crypto?.getRandomValues?.(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("") || `r${Date.now()}${Math.random().toString(36).slice(2)}`;
}

export class TycoonGameSession {
  private seatToken: string | null = null;
  private role: "player" | "spectator" | null = null;
  private room: PublicRoomView | null = null;
  private viewerIsHost = false;
  private viewerReady = false;
  private lastSnapshotVersion = -1;
  private lastRole: string | null = null;
  private lastSeq = 0;
  private firstSnapshot = true;
  private chatSinceMs = 0;
  private chatChannel: ChatChannel | null = null;
  private chatLog: ChatMessage[] = [];
  private snapshotErrors = 0;
  private timers = new Set<unknown>();
  private stopped = false;
  private completed = false;
  private presence: { players: number; spectators: number } | null = null;
  private status: SessionStatus = { phase: "connecting", role: null, message: "Connecting to the match...", presence: null, completed: false };

  constructor(private readonly deps: GameSessionDeps) {}

  private setT(fn: () => void, ms: number) {
    const h = (this.deps.setTimeoutFn ?? ((f, m) => setTimeout(f, m)))(fn, ms);
    this.timers.add(h);
    return h;
  }

  private emitStatus(patch: Partial<SessionStatus>) {
    this.status = { ...this.status, ...patch, role: this.role, presence: this.presence, completed: this.completed };
    this.deps.onStatus(this.status);
  }

  get currentStatus(): SessionStatus {
    return this.status;
  }

  /** Called once the Godot iframe completed its handshake (and again if the frame reloads). */
  onGameReady(): void {
    this.lastSnapshotVersion = -1;
    this.firstSnapshot = true;
    this.pushRoomState();
    this.chatLog = [];
    this.chatSinceMs = 0;
    void this.pollSnapshot(true);
    void this.pollChat();
  }

  async start(): Promise<void> {
    this.stopped = false;
    const room = await this.deps.api.roomByMatch(this.deps.matchId);
    if (!room.ok) {
      this.emitStatus({ phase: "error", message: this.describe(room, "This match could not be found, or it is private.") });
      return;
    }
    this.room = room.room;
    this.viewerIsHost = room.viewerIsHost;
    this.viewerReady = room.viewerReady;

    const first = await this.deps.api.snapshot(this.deps.matchId, 0);
    if (!first.ok) {
      this.emitStatus({ phase: "error", message: this.describe(first, "Could not load the match.") });
      return;
    }
    this.role = first.role;
    if (first.role === "player") await this.acquireSeat();
    this.emitStatus({ phase: "live", message: first.role === "player" ? "You are seated." : "You are spectating." });

    this.loop(() => this.pollSnapshot(false), () => this.snapshotDelay());
    this.loop(() => this.pollChat(), () => (this.deps.lowData?.() ? CHAT_MS * 2 : CHAT_MS));
    this.loop(() => this.refreshRoom(), () => ROOM_MS);
    if (this.role === "player") this.loop(() => this.heartbeat(), () => HEARTBEAT_MS);
  }

  stop(): void {
    this.stopped = true;
    for (const h of this.timers) (this.deps.clearTimeoutFn ?? ((x) => clearTimeout(x as ReturnType<typeof setTimeout>)))(h);
    this.timers.clear();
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
    const base = this.deps.isHidden?.() ? SNAPSHOT_HIDDEN_MS : this.deps.lowData?.() ? SNAPSHOT_LOW_MS : SNAPSHOT_MS;
    if (this.completed) return SNAPSHOT_HIDDEN_MS;
    return Math.min(MAX_BACKOFF_MS, base * 2 ** Math.min(this.snapshotErrors, 3));
  }

  private describe(f: ApiFailure, fallback: string): string {
    if (f.status === 401) return "Sign in to join this match.";
    if (f.status === 429) return "Too many requests. Slowing down...";
    if (f.status === 503) return "Property Tycoon is not available right now.";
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
    this.seatToken = (res.session as SeatSessionInfo).seatToken;
    return true;
  }

  /* ───────────────────────────── polling ───────────────────────────── */

  private chain: Promise<void> = Promise.resolve();

  /** Polls are serialised so a post-action poll can never interleave with the timer poll (ordering of events/snapshots). */
  pollSnapshot(force: boolean): Promise<void> {
    this.chain = this.chain.then(() => this.doPollSnapshot(force)).catch(() => undefined);
    return this.chain;
  }

  private async doPollSnapshot(force: boolean): Promise<void> {
    if (this.stopped) return;
    const res = await this.deps.api.snapshot(this.deps.matchId, this.firstSnapshot ? 0 : this.lastSeq);
    if (!res.ok) {
      this.snapshotErrors += 1;
      if (res.status === 404) {
        this.emitStatus({ phase: "error", message: this.describe(res, "This match is no longer available.") });
        this.stop();
        return;
      }
      this.emitStatus({ phase: "reconnecting", message: this.describe(res, "Connection lost. Reconnecting...") });
      return;
    }
    const wasReconnecting = this.status.phase === "reconnecting";
    this.snapshotErrors = 0;
    this.presence = res.presence;
    if (res.role !== this.role) {
      this.role = res.role;
      if (res.role === "player" && !this.seatToken) await this.acquireSeat();
    }
    // Replay the event backlog only when it is fresh; on first load / reconnect we just sync state.
    if (!this.firstSnapshot) {
      const fresh = res.events.filter((e) => e.seq > this.lastSeq).slice(-MAX_EVENTS_PER_PUSH);
      for (const e of fresh) this.deps.send("PUBLIC_EVENT", e);
    }
    this.lastSeq = Math.max(this.lastSeq, res.highestSeq);
    this.firstSnapshot = false;

    const snap = res.snapshot as TycoonSnapshot;
    const version = Number((snap as unknown as { snapshotVersion?: number }).snapshotVersion ?? 0);
    if (force || version !== this.lastSnapshotVersion || this.lastRole !== res.role) {
      this.lastSnapshotVersion = version;
      this.lastRole = res.role;
      this.deps.send("GAME_SNAPSHOT", snap);
    }
    const done = Boolean((snap as unknown as { result?: unknown }).result);
    if (done && !this.completed) {
      this.completed = true;
      this.emitStatus({ phase: "ended", message: "The match is over." });
    } else if (wasReconnecting || this.status.phase !== "live") {
      if (!done) this.emitStatus({ phase: "live", message: res.role === "player" ? "You are seated." : "You are spectating." });
    } else {
      this.emitStatus({});
    }
  }

  async pollChat(): Promise<void> {
    if (this.stopped) return;
    const res = await this.deps.api.chatRead(this.deps.matchId, this.chatSinceMs);
    if (!res.ok) return;
    const channelChanged = this.chatChannel !== res.channel;
    this.chatChannel = res.channel;
    if (res.messages.length === 0 && !channelChanged) return;
    const known = new Set(this.chatLog.map((m) => m.id));
    for (const m of res.messages) if (!known.has(m.id)) this.chatLog.push(m);
    this.chatLog = this.chatLog.slice(-60);
    const newest = this.chatLog.reduce((t, m) => Math.max(t, m.createdAtMs), this.chatSinceMs);
    this.chatSinceMs = newest;
    this.deps.send("CHAT_STATE", {
      channel: res.channel,
      messages: this.chatLog.map((m) => ({ displayName: m.displayName, body: m.body, atMs: m.createdAtMs })),
    });
  }

  private async heartbeat(): Promise<void> {
    if (this.seatToken) await this.deps.api.heartbeat(this.deps.matchId, this.seatToken);
  }

  async refreshRoom(): Promise<void> {
    const res = await this.deps.api.roomByMatch(this.deps.matchId);
    if (!res.ok) return;
    this.room = res.room;
    this.viewerIsHost = res.viewerIsHost;
    this.viewerReady = res.viewerReady;
    this.pushRoomState();
    if (res.room.tournamentId) {
      const t = await this.deps.api.tournament(res.room.tournamentId);
      if (t.ok) this.deps.send("TOURNAMENT_STATE", t.tournament as TournamentView);
    }
  }

  private pushRoomState() {
    if (!this.room) return;
    this.deps.send("ROOM_STATE", {
      room: this.room,
      realValueEnabled: this.deps.realValueEnabled,
      viewerIsHost: this.viewerIsHost,
      viewerReady: this.viewerReady,
    });
  }

  /* ───────────────────────────── intents ───────────────────────────── */

  async handleGameAction(action: GameActionRequest): Promise<void> {
    const result = (ok: boolean, message: string, code?: string) =>
      this.deps.send("ACTION_RESULT", { ok, message, code: code ?? null, clientActionId: action.clientActionId, type: action.type });
    if (this.role !== "player") return void result(false, "Spectators cannot take game actions.", "NOT_A_PLAYER");
    if (!this.seatToken && !(await this.acquireSeat())) return void result(false, "Your seat could not be verified. Try reconnecting.", "NO_SEAT");

    let res = await this.deps.api.submitAction(this.deps.matchId, { type: action.type, clientActionId: action.clientActionId, payload: action.payload }, this.seatToken);
    // An expired/revoked token (e.g. second tab reconnected) is refreshed exactly once, then the action retried.
    if (!res.ok && (res.status === 401 || res.status === 403) && res.code !== "NOT_A_PLAYER") {
      if (await this.acquireSeat()) {
        res = await this.deps.api.submitAction(this.deps.matchId, { type: action.type, clientActionId: action.clientActionId, payload: action.payload }, this.seatToken);
      }
    }
    if (!res.ok) return void result(false, this.describe(res, "That action was not accepted."), res.code);
    result(true, "ok");
    // Events first (animations), then the authoritative snapshot.
    await this.pollSnapshot(true);
  }

  /* ───────────────────────────── UI requests ───────────────────────────── */

  async handleUiRequest(kind: UiRequestKind, payload: Record<string, unknown>): Promise<void> {
    switch (kind) {
      case "CHAT_SEND": {
        const body = typeof payload.body === "string" ? payload.body : "";
        const stickerId = typeof payload.stickerId === "string" && payload.stickerId.length <= 64 ? payload.stickerId : undefined;
        const res = await this.deps.api.chatPost(this.deps.matchId, body, stickerId);
        if (!res.ok) this.deps.send("ACTION_RESULT", { ok: false, message: this.describe(res, "Message not sent."), code: res.code });
        else await this.pollChat();
        return;
      }
      case "TOPUP_REQUEST":
        return this.handleTopUp(payload);
      case "ROOM_ACTION":
        return this.handleRoomAction(payload);
      case "TOURNAMENT_ACTION":
        return this.handleTournamentAction(payload);
      case "RECONNECT_REQUEST":
        this.snapshotErrors = 0;
        await this.acquireSeat();
        this.onGameReady();
        return;
      case "SETTINGS_CHANGED":
        return; // persisted by the React shell (see GodotGameBridge); nothing server-side
      case "OPEN_GIFT_PICKER":
        return; // opens the web gift picker; handled by the React shell (see GameSessionProvider)
    }
  }

  private async handleTopUp(payload: Record<string, unknown>) {
    const fail = (message: string, code?: string) => this.deps.send("ACTION_RESULT", { ok: false, message, code: code ?? null });
    if (!this.deps.realValueEnabled) return void fail("Top-ups are unavailable: real-value modes are off. No TRC Coin was moved.", "REAL_VALUE_DISABLED");
    if (this.role !== "player") return void fail("Only seated players can top up.", "NOT_A_PLAYER");
    const packId = typeof payload.packId === "string" ? payload.packId : "";
    if (!packId) return void fail("Choose a top-up pack.", "BAD_REQUEST");
    // A fresh requestId per user click makes the ledger posting idempotent per attempt.
    const res = await this.deps.api.topUp(this.deps.matchId, { packId, requestId: requestId() }, this.seatToken);
    if (!res.ok) return void fail(this.describe(res, "Top-up failed."), res.code);
    this.deps.send("ACTION_RESULT", { ok: true, message: "Top-up applied." });
    await this.pollSnapshot(true);
  }

  private async handleRoomAction(payload: Record<string, unknown>) {
    const action = typeof payload.action === "string" ? payload.action : "";
    const notify = (ok: boolean, message: string, code?: string) => this.deps.send("ACTION_RESULT", { ok, message, code: code ?? null });
    const roomId = this.room?.id;
    if (action === "exit_match") {
      // Leaving the page is not a forfeit. Forfeiting is an explicit FORFEIT_MATCH intent.
      this.deps.navigate("/property-tycoon");
      return;
    }
    if (!roomId) return void notify(false, "Room is not loaded yet.", "NO_ROOM");
    if (action === "ready") {
      const r = await this.deps.api.setReady(roomId, payload.ready !== false);
      if (!r.ok) return void notify(false, this.describe(r, "Could not change ready state."), r.code);
      this.room = r.room;
      this.viewerReady = payload.ready !== false;
      return void this.pushRoomState();
    }
    if (action === "leave") {
      const r = await this.deps.api.leaveRoom(roomId);
      if (!r.ok) return void notify(false, this.describe(r, "Could not leave the room."), r.code);
      return void this.deps.navigate("/property-tycoon");
    }
    if (action === "start") {
      const r = await this.deps.api.startRoom(roomId);
      if (!r.ok) return void notify(false, this.describe(r, "Could not start the match."), r.code);
      return void this.deps.navigate(`/property-tycoon/${encodeURIComponent(r.matchId)}`);
    }
    if (action === "create") {
      const r = await this.deps.api.createRoom({
        visibility: str(payload.visibility),
        mode: str(payload.mode),
        objective: str(payload.objective),
        maxPlayers: num(payload.maxPlayers),
        entryTrc: num(payload.entryTrc),
      });
      if (!r.ok) return void notify(false, this.describe(r, "Could not create the room."), r.code);
      return void this.deps.navigate(`/property-tycoon/room/${encodeURIComponent(r.room.id)}`);
    }
    notify(false, "That room action is not supported here.", "UNSUPPORTED");
  }

  private async handleTournamentAction(payload: Record<string, unknown>) {
    const notify = (ok: boolean, message: string, code?: string) => this.deps.send("ACTION_RESULT", { ok, message, code: code ?? null });
    const tournamentId = this.room?.tournamentId;
    if (!tournamentId) return void notify(false, "This match is not part of a tournament.", "NO_TOURNAMENT");
    const action = payload.action;
    const res = action === "register" ? await this.deps.api.registerTournament(tournamentId) : action === "start" ? await this.deps.api.startTournament(tournamentId) : null;
    if (!res) return void notify(false, "That tournament action is not supported.", "UNSUPPORTED");
    if (!res.ok) return void notify(false, this.describe(res, "Tournament action failed."), res.code);
    await this.refreshRoom();
  }
}

function str(v: unknown): string | undefined {
  return typeof v === "string" ? v : undefined;
}
function num(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) ? v : undefined;
}

