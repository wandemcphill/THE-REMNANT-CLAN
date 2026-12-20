/**
 * Shared test world: in-memory store + deterministic fakes for every dependency seam. Test-only (never imported by app code).
 * Drives the REAL router and services, so a passing suite exercises the same code the API routes call.
 */
import { createHmac } from "node:crypto";
import { getConnectionsActivityCatalog } from "../activity-registry";
import { route, type ApiResult } from "../api/router";
import type { ChallengeGateway, Deps, DiditProvider, ImageProcessor, MediaStorage, NotifyInput } from "../services/deps";
import { seedQuestionBank } from "../services/questionnaire";
import { MemoryConnectionsStore } from "../memory-store";

export const T0 = Date.parse("2026-12-17T12:00:00Z");
export const DAY = 86_400_000;
export const HOUR = 3_600_000;
export const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** Smallest byte sequences that pass the server's content sniffing. */
export const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0]);
export const MP4 = new Uint8Array([0, 0, 0, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d, 0, 0, 0, 0, 1, 2, 3]);

export interface World {
  store: MemoryConnectionsStore;
  deps: Deps;
  clock: { t: number };
  notices: NotifyInput[];
  blobs: Map<string, Uint8Array>;
  challengeLog: Array<{ id: string; input: Parameters<ChallengeGateway["create"]>[0]; status: string }>;
  didit: { on: boolean; sessions: number };
  flags: { purchases: boolean };
  advance(ms: number): void;
  member(n: number, opts?: MemberOpts): Promise<string>;
  api(userId: string, method: string, path: string, body?: Record<string, unknown>, opts?: { query?: Record<string, string>; staff?: boolean }): Promise<ApiResult>;
  ok(userId: string, method: string, path: string, body?: Record<string, unknown>, query?: Record<string, string>): Promise<Record<string, any>>; // eslint-disable-line @typescript-eslint/no-explicit-any
  noticesFor(userId: string): NotifyInput[];
}

export interface MemberOpts {
  dob?: string; gender?: "man" | "woman" | "non_binary"; name?: string; pillars?: string[]; vis?: "discoverable" | "private_browsing" | "request_only" | "completely_hidden";
  intentions?: string[]; interestedIn?: string[]; friendship?: string[]; city?: string; religion?: string; discloseReligion?: boolean;
  attributes?: Record<string, unknown>; role?: string; interests?: string[]; photoMode?: string; skipActivation?: boolean; extra?: Record<string, unknown>;
}

export async function makeWorld(): Promise<World> {
  const store = new MemoryConnectionsStore();
  const clock = { t: T0 };
  store.now = () => clock.t;
  const notices: NotifyInput[] = [];
  const blobs = new Map<string, Uint8Array>();
  const didit = { on: true, sessions: 0 };
  const flags = { purchases: true };
  const challengeLog: World["challengeLog"] = [];

  const media: MediaStorage = {
    async put(key, bytes) { blobs.set(key, bytes); },
    async remove(keys) { for (const k of keys) blobs.delete(k); },
    async sign(key, ttl) { return `https://signed.test/${key}?ttl=${ttl}`; },
    async get(key) { const b = blobs.get(key); if (!b) throw new Error("missing"); return b; },
  };
  const tag = (s: string, src: Uint8Array) => new Uint8Array([...new TextEncoder().encode(s), ...src.slice(0, 4)]);
  const images: ImageProcessor = {
    async derive(original) {
      if (original.byteLength < 4) throw new Error("corrupt");
      return { display: tag("D", original), blurred: tag("B", original), silhouette: new TextEncoder().encode("S-generic"), width: 100, height: 100 };
    },
  };
  const diditProvider: DiditProvider = {
    configured: () => didit.on,
    async createSession({ userId }) { didit.sessions += 1; return { sessionId: `sess-${userId.slice(-4)}-${didit.sessions}`, url: `https://verify.test/s/${didit.sessions}` }; },
  };
  const challenges: ChallengeGateway = {
    games: () =>
      getConnectionsActivityCatalog().map((g) => ({
        gameType: g.gameType,
        category: g.category,
        groupLabel: g.groupLabel,
        label: g.label,
        description: g.description,
        mainHubRoute: g.mainHubRoute,
        accent: g.accent,
        entryType: g.entryType,
        modes:
          g.gameType === "quiz_arena"
            ? [...g.modes, { id: "duel", label: "1v1 duel", maxPlayers: 2 }]
            : [...g.modes],
      })),
    async create(input) { const id = `ch-${challengeLog.length + 1}`; challengeLog.push({ id, input, status: "open" }); return { id, token: `tok-${id}`, path: `/challenges/tok-${id}` }; },
    async cancel(id) { const c = challengeLog.find((x) => x.id === id); if (c) c.status = "cancelled"; },
    async state(id) {
      const c = challengeLog.find((x) => x.id === id);
      return c
        ? {
            status: c.status,
            arenaMatchId: c.status === "started" || c.status === "completed" ? "arena-1" : null,
            redirectTo: c.status === "started" || c.status === "completed" ? "/arena/arena-1" : null,
          }
        : null;
    },
  };

  const deps: Deps = {
    store, media, images, didit: diditProvider, challenges,
    notifier: { async notify(n) { notices.push(n); } },
    now: () => clock.t,
    flags: { purchases: () => flags.purchases },
  };
  await seedQuestionBank(store, clock.t);

  const world: World = {
    store, deps, clock, notices, blobs, challengeLog, didit, flags,
    advance(ms) { clock.t += ms; },
    async member(n, o = {}) {
      const id = uid(n);
      store.seedAccount(id, `user${n}`, o.role ?? "member");
      if (o.skipActivation) return id;
      const r = await world.api(id, "POST", "activate", {
        dateOfBirth: o.dob ?? "1994-06-01",
        displayName: o.name ?? `Member ${n}`,
        gender: o.gender ?? (n % 2 ? "man" : "woman"),
        enabledPillars: o.pillars ?? ["love", "friends"],
        visLove: o.vis ?? "discoverable", visFriends: o.vis ?? "discoverable", visNikah: o.vis ?? "discoverable",
        romanticIntentions: o.intentions ?? ["serious"],
        romanticInterestedIn: o.interestedIn ?? ((o.gender ?? (n % 2 ? "man" : "woman")) === "man" ? ["woman"] : ["man"]),
        friendshipCategories: o.friendship ?? [],
        countryCode: "NG", stateRegion: "Lagos", city: o.city ?? "Ikeja",
        interests: o.interests ?? ["music", "travel", "football"],
        attributes: o.attributes ?? {},
        ...(o.photoMode ? { photoMode: o.photoMode } : {}),
        ...(o.religion ? { sensitive: { religion: o.religion, discloseReligion: o.discloseReligion === true } } : {}),
        ...(o.extra ?? {}),
      }, { staff: false });
      if (r.status !== 200) throw new Error(`activate(${n}) failed: ${JSON.stringify(r.body)}`);
      return id;
    },
    async api(userId, method, path, body = {}, opts = {}) {
      const [p, ...rest] = path.split("?");
      const query = new URLSearchParams(opts.query ?? (rest.length ? rest.join("?") : ""));
      return route(
        { deps, userId, role: opts.staff ? "clan_admin" : "member", isStaff: opts.staff === true, origin: "https://trc.test" },
        { method, path: p.split("/").filter(Boolean), query, body },
      );
    },
    async ok(userId, method, path, body, query) {
      const r = await world.api(userId, method, path, body, { query });
      if (r.status !== 200) throw new Error(`${method} ${path} -> ${r.status} ${JSON.stringify(r.body)}`);
      return r.body;
    },
    noticesFor: (u) => notices.filter((n) => n.recipientId === u),
  };
  return world;
}

/** HMAC helper for webhook tests (header names are verified against the handler, not the provider). */
export const sign = (secret: string, payload: string, ts: number) => createHmac("sha256", secret).update(`${ts}.${payload}`).digest("hex");
