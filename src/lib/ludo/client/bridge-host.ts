/**
 * React-side half of the Godot <-> TRC bridge (`trc.ludo-3d.bridge/1`).
 * The Godot half lives in clients/trc-ludo-3d/scripts/bridge + core/bridge_protocol.gd.
 *
 * Rules enforced here (and covered by bridge-host.test.ts):
 *  - only messages whose `event.source` is OUR iframe window and whose `event.origin` is exactly our origin
 *  - `postMessage` is always sent with the exact origin, never "*"
 *  - after the handshake every message must echo the nonce, and `seq` must strictly increase (no replays)
 *  - identity keys (actorId, userId, playerId, seatToken, ...) are stripped at every depth: the actor is the
 *    authenticated TRC session, the seat token is held by the host and never given to Godot
 *  - intents and UI request kinds are allow-listed; everything else is dropped. There is no intent that can
 *    carry dice, a result, a balance or a theme grant.
 *  - inbound rate limit so a compromised/looping game cannot flood the API
 */

export const BRIDGE_PROTOCOL = "trc.ludo-3d.bridge/1";
export const HOST_SOURCE = "TRC_LUDO_HOST";
export const GAME_SOURCE = "TRC_LUDO_GODOT";

/** Mirrors INTENT_TYPES in bridge_protocol.gd. */
export const LUDO_INTENT_TYPES = ["REQUEST_ROLL", "SELECT_MOVE", "RESIGN"] as const;
export type LudoIntentType = (typeof LUDO_INTENT_TYPES)[number];

/** Mirrors UI_REQUEST_KINDS in bridge_protocol.gd. */
export const UI_REQUEST_KINDS = ["LEAVE_MATCH", "REQUEST_SNAPSHOT", "REMATCH", "SETTINGS_CHANGED", "HEARTBEAT", "PRACTICE_STATE"] as const;
export type UiRequestKind = (typeof UI_REQUEST_KINDS)[number];

/** Mirrors INBOUND_TYPES in bridge_protocol.gd. */
export const HOST_MESSAGE_TYPES = ["HOST_INIT", "MATCH_SNAPSHOT", "SETTINGS_UPDATE", "ACTION_RESULT"] as const;
export type HostMessageType = (typeof HOST_MESSAGE_TYPES)[number];

/** Mirrors FORBIDDEN_PAYLOAD_KEYS in bridge_protocol.gd (and is parity-tested). */
export const FORBIDDEN_PAYLOAD_KEYS: readonly string[] = [
  "actorId",
  "actor_id",
  "userId",
  "user_id",
  "playerId",
  "player_id",
  "seatToken",
  "seat_token",
  "sessionToken",
  "session_token",
];

const MAX_DEPTH = 8;
const MAX_PAYLOAD_CHARS = 8192;

export function stripIdentity(value: unknown, depth = 0): unknown {
  if (depth > MAX_DEPTH) return null;
  if (Array.isArray(value)) return value.slice(0, 200).map((v) => stripIdentity(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_PAYLOAD_KEYS.includes(k) || k === "__proto__" || k === "constructor" || k === "prototype") continue;
      out[k] = stripIdentity(v, depth + 1);
    }
    return out;
  }
  return value;
}

function cleanPayload(raw: unknown): Record<string, unknown> | null {
  if (raw === undefined || raw === null) return {};
  if (typeof raw !== "object" || Array.isArray(raw)) return null;
  const cleaned = stripIdentity(raw) as Record<string, unknown>;
  try {
    if (JSON.stringify(cleaned).length > MAX_PAYLOAD_CHARS) return null;
  } catch {
    return null;
  }
  return cleaned;
}

export interface GameActionRequest {
  type: LudoIntentType;
  clientActionId: string;
  payload: Record<string, unknown>;
}

export interface BridgeHandlers {
  onGameAction(action: GameActionRequest): void;
  onUiRequest(kind: UiRequestKind, payload: Record<string, unknown>): void;
  /** Called once per GODOT_READY so the host can deliver the first state. */
  onHandshake?(): void;
}

export interface BridgeHostOptions {
  /** The iframe's contentWindow (resolved lazily; it changes if the frame reloads). */
  frameWindow: () => { postMessage(message: unknown, targetOrigin: string): void } | null;
  /** Exact origin of this page (and therefore of the same-origin game iframe). Never "*". */
  hostOrigin: string;
  handlers: BridgeHandlers;
  /** Optional server-issued nonce; a random one is generated otherwise. Must be 16-128 chars. */
  nonce?: string;
  now?: () => number;
  /** Max inbound messages per second (default 30). */
  maxPerSecond?: number;
  /** Extra HOST_INIT payload (profile, owned themes, mode). Evaluated on every handshake. */
  initData?: () => Record<string, unknown>;
  initialSettings?: Record<string, unknown>;
}

export interface InboundEvent {
  origin: string;
  source: unknown;
  data: unknown;
}

export function randomNonce(): string {
  const bytes = new Uint8Array(24);
  (globalThis.crypto ?? ({} as Crypto)).getRandomValues?.(bytes);
  let out = "";
  for (const b of bytes) out += b.toString(16).padStart(2, "0");
  return /^0+$/.test(out) ? `n${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}` : out;
}

export class LudoBridgeHost {
  readonly nonce: string;
  private lastSeq = 0;
  private windowStart = 0;
  private windowCount = 0;
  private handshakes = 0;
  rejected = 0;
  lastRejectReason = "";
  private settings: Record<string, unknown>;

  constructor(private readonly opts: BridgeHostOptions) {
    if (!/^https?:\/\/[A-Za-z0-9.\-]+(:[0-9]{1,5})?$/.test(opts.hostOrigin)) {
      throw new Error("LudoBridgeHost needs an exact http(s) origin; wildcards are refused");
    }
    const nonce = opts.nonce && opts.nonce.length >= 16 && opts.nonce.length <= 128 ? opts.nonce : randomNonce();
    this.nonce = nonce;
    this.settings = opts.initialSettings ?? {};
  }

  private now() {
    return (this.opts.now ?? Date.now)();
  }

  private reject(reason: string): false {
    this.rejected += 1;
    this.lastRejectReason = reason;
    return false;
  }

  get handshakeCount() {
    return this.handshakes;
  }

  /** Entry point for window "message" events. Returns true when the message was accepted. */
  handleMessage(event: InboundEvent): boolean {
    const frame = this.opts.frameWindow();
    if (!frame || event.source !== frame) return this.reject("wrong_source");
    if (event.origin !== this.opts.hostOrigin) return this.reject("wrong_origin");

    const nowMs = this.now();
    if (nowMs - this.windowStart >= 1000) {
      this.windowStart = nowMs;
      this.windowCount = 0;
    }
    this.windowCount += 1;
    if (this.windowCount > (this.opts.maxPerSecond ?? 30)) return this.reject("rate_limited");

    const msg = event.data;
    if (!msg || typeof msg !== "object" || Array.isArray(msg)) return this.reject("not_object");
    const m = msg as Record<string, unknown>;
    if (m.source !== GAME_SOURCE) return this.reject("bad_source");
    if (m.protocol !== BRIDGE_PROTOCOL) return this.reject("bad_protocol");

    if (m.type === "GODOT_READY") {
      // Safe to repeat: the same nonce is re-sent, Godot ignores a second HOST_INIT, and a reloaded game recovers.
      this.handshakes += 1;
      this.send("HOST_INIT", { ...(this.opts.initData?.() ?? {}), settings: this.settings }, true);
      this.opts.handlers.onHandshake?.();
      return true;
    }

    if (m.nonce !== this.nonce) return this.reject("bad_nonce");
    const seq = typeof m.seq === "number" && Number.isFinite(m.seq) ? m.seq : 0;
    if (seq <= this.lastSeq) return this.reject("replayed_seq");
    this.lastSeq = seq;

    if (m.type === "GAME_ACTION") {
      const a = m.action as Record<string, unknown> | undefined;
      if (!a || typeof a !== "object") return this.reject("bad_action");
      const type = a.type;
      if (typeof type !== "string" || !(LUDO_INTENT_TYPES as readonly string[]).includes(type)) return this.reject("unknown_intent");
      const id = a.clientActionId;
      // The server enforces 8-64 URL-safe characters; reject early so a malformed id never reaches the API.
      if (typeof id !== "string" || !/^[A-Za-z0-9_-]{8,64}$/.test(id)) return this.reject("bad_action_id");
      const payload = cleanPayload(a.payload);
      if (!payload) return this.reject("bad_payload");
      this.opts.handlers.onGameAction({ type: type as LudoIntentType, clientActionId: id, payload });
      return true;
    }

    if (m.type === "UI_REQUEST") {
      const kind = m.kind;
      if (typeof kind !== "string" || !(UI_REQUEST_KINDS as readonly string[]).includes(kind)) return this.reject("unknown_kind");
      const payload = cleanPayload(m.payload);
      if (!payload) return this.reject("bad_payload");
      this.opts.handlers.onUiRequest(kind as UiRequestKind, payload);
      return true;
    }

    return this.reject("unknown_type");
  }

  updateSettings(patch: Record<string, unknown>): void {
    this.settings = { ...this.settings, ...patch };
  }

  /** Sends one message to the game. Never uses a wildcard target origin. */
  send(type: HostMessageType, data: unknown, includeNonce = true): boolean {
    const frame = this.opts.frameWindow();
    if (!frame) return false;
    frame.postMessage(
      {
        source: HOST_SOURCE,
        protocol: BRIDGE_PROTOCOL,
        type,
        nonce: includeNonce ? this.nonce : undefined,
        data: data ?? {},
      },
      this.opts.hostOrigin
    );
    return true;
  }
}
