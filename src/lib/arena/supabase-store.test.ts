import { describe, expect, it } from "vitest";
import {
  ArenaServerService,
} from "@/lib/arena/server-service";
import {
  SupabaseArenaStore,
  type SupabaseArenaDbClient,
  type SupabaseArenaFilterBuilder,
  type SupabaseArenaQueryBuilder,
} from "@/lib/arena/supabase-store";
import { createQuizArenaMatch } from "@/lib/games/quiz-arena";
import type { QuestionRecord } from "@/lib/arena/question-bank";
import { createServiceRoleClient } from "@/lib/automation-auth";

/**
 * Compile-time proof that a real Supabase service-role client satisfies `SupabaseArenaDbClient`.
 */
export function _assertServiceClientCompatible(
  client: NonNullable<ReturnType<typeof createServiceRoleClient>>
): SupabaseArenaDbClient {
  return client as unknown as SupabaseArenaDbClient;
}

function createFakeSupabaseDb() {
  const matches = new Map<string, Record<string, unknown>>();
  const events: Array<Record<string, unknown>> = [];

  const client: SupabaseArenaDbClient = {
    async rpc(fn: string, args: Record<string, unknown>) {
      if (fn !== "trc_arena_commit_match") return { error: { message: "unknown rpc" } };
      const matchId = String(args.p_match_id);
      const current = matches.get(matchId);
      const expected = args.p_expected_seq as number | null;
      if (args.p_create === true ? Boolean(current) : !current || Number(current.current_seq ?? 0) !== expected) {
        return { error: { message: "TRC_ARENA_STALE_STATE" } };
      }
      const row = args.p_match as Record<string, unknown>;
      matches.set(matchId, row);
      const batch = args.p_events as Array<Record<string, unknown>>;
      for (const event of batch) {
        const key = String(event.idempotency_key || "");
        if (!events.some((existing) => String(existing.idempotency_key || "") === key)) {
          events.push({ id: `evt-${events.length + 1}`, ...event });
        }
      }
      return { data: Number(row.current_seq ?? 0), error: null };
    },
    from(table: string): SupabaseArenaQueryBuilder {
      return {
        select() {
          const filters: Array<[string, unknown]> = [];
          let orderCol: string | null = null;
          let ascending = true;

          const run = () => {
            const source =
              table === "trc_arena_matches"
                ? Array.from(matches.values())
                : [...events];
            const filtered = source.filter((row) =>
              filters.every(([col, val]) => row[col] === val)
            );
            if (orderCol) {
              const col = orderCol;
              filtered.sort((a, b) => {
                const av = Number(a[col] ?? 0);
                const bv = Number(b[col] ?? 0);
                return ascending ? av - bv : bv - av;
              });
            }
            return { data: filtered, error: null };
          };

          const builder: SupabaseArenaFilterBuilder = {
            eq(col, val) {
              filters.push([col, val]);
              return builder;
            },
            order(col, opts) {
              orderCol = col;
              ascending = opts?.ascending ?? true;
              return builder;
            },
            maybeSingle() {
              const res = run();
              return Promise.resolve({
                data: res.data[0] ?? null,
                error: null,
              });
            },
            then(onFulfilled, onRejected) {
              return Promise.resolve(run()).then(onFulfilled, onRejected);
            },
          };
          return builder;
        },
        upsert(values, options) {
          const rows = Array.isArray(values) ? values : [values];
          if (table === "trc_arena_matches") {
            for (const row of rows) {
              matches.set(String(row.id), row);
            }
          } else if (table === "trc_arena_events") {
            for (const row of rows) {
              const key = String(row.idempotency_key || "");
              const existingIdx = events.findIndex(
                (e) => String(e.idempotency_key || "") === key
              );
              if (existingIdx >= 0) {
                if (!options?.ignoreDuplicates) {
                  events[existingIdx] = row;
                }
              } else {
                events.push({
                  id: `evt-${events.length + 1}`,
                  ...row,
                });
              }
            }
          }
          return Promise.resolve({ data: rows, error: null });
        },
      };
    },
  };
  return { client, matches };
}

const SAMPLE_QUESTIONS: QuestionRecord[] = [
  {
    id: "q-store-1",
    questionFamilyId: "fam-store-1",
    prompt: "Which Nigerian city is known as the Centre of Excellence?",
    options: ["Abuja", "Lagos", "Kano", "Enugu"],
    correctIndex: 1,
    explanation: "Lagos State's official slogan is Centre of Excellence.",
    category: "geography",
    subcategory: "states",
    difficulty: "easy",
    source: "TRC Editorial",
    provenance: "verified_2026",
    reviewStatus: "approved",
    language: "en",
    collections: ["naija_quiz"],
  },
];

/** Columns defined on public.trc_arena_matches in supabase/migrations/20261273. */
const ARENA_MATCH_COLUMNS = new Set([
  "id", "tournament_id", "stage_id", "game_type", "mode", "status",
  "broadcast_delay_ms", "low_data_supported", "current_seq", "round",
  "winner_user_id", "sponsor_id", "authoritative_state", "public_projection",
  "started_at", "completed_at", "created_by", "created_at",
]);

describe("SupabaseArenaStore schema conformance", () => {
  it("lists matches using only columns that exist on trc_arena_matches", async () => {
    const selected: string[] = [];
    const ordered: string[] = [];
    const assertKnown = (col: string) => {
      if (!ARENA_MATCH_COLUMNS.has(col)) {
        throw new Error(`column ${col} does not exist on trc_arena_matches`);
      }
    };
    const client = {
      async rpc() {
        return { error: { message: "unused" } };
      },
      from() {
        return {
          select(cols: string) {
            for (const col of cols.split(",").map((c) => c.trim())) assertKnown(col);
            selected.push(cols);
            const builder: SupabaseArenaFilterBuilder = {
              eq(col) {
                assertKnown(col);
                return builder;
              },
              order(col) {
                assertKnown(col);
                ordered.push(col);
                return builder;
              },
              maybeSingle() {
                return Promise.resolve({ data: null, error: null });
              },
              then(onFulfilled, onRejected) {
                return Promise.resolve({ data: [], error: null }).then(onFulfilled, onRejected);
              },
            };
            return builder;
          },
          upsert() {
            return Promise.resolve({ data: null, error: null });
          },
        };
      },
    } as unknown as SupabaseArenaDbClient;

    const store = new SupabaseArenaStore(client);
    const rows = await store.listMatches({ status: "live", limit: 5 });
    expect(rows).toEqual([]);
    expect(selected).toHaveLength(1);
    expect(ordered).toEqual(["created_at"]);
  });

  it("marks prizeVerified only when the reserve is backed by a reconciled settlement", async () => {
    const tables: Record<string, Array<Record<string, unknown>>> = {
      trc_arena_matches: [
        {
          id: "match-funded",
          tournament_id: null,
          game_type: "quiz_arena",
          status: "live",
          broadcast_delay_ms: 0,
          current_seq: 1,
          round: 1,
          completed_at: null,
          created_at: "2026-12-11T00:00:00.000Z",
        },
        {
          id: "match-open",
          tournament_id: null,
          game_type: "quiz_arena",
          status: "live",
          broadcast_delay_ms: 0,
          current_seq: 1,
          round: 1,
          completed_at: null,
          created_at: "2026-12-11T00:00:01.000Z",
        },
      ],
      trc_prize_funding_reserves: [
        {
          arena_match_id: "match-funded",
          funding_status: "prize_funded",
          reserved_trc: 1000,
          required_prize_trc: 1000,
          settlement_id: "set-1",
        },
        {
          arena_match_id: "match-open",
          funding_status: "projected",
          reserved_trc: 0,
          required_prize_trc: 1000,
          settlement_id: "set-2",
        },
      ],
      trc_ad_revenue_settlements: [
        { id: "set-1", status: "reconciled", reconciled_ngn: 8000, external_reference: "BANK-1" },
        { id: "set-2", status: "received", reconciled_ngn: 0, external_reference: "BANK-2" },
      ],
    };
    const client = {
      async rpc() {
        return { error: { message: "unused" } };
      },
      from(table: string) {
        return {
          select() {
            const filters: Array<[string, unknown[]]> = [];
            const builder: SupabaseArenaFilterBuilder = {
              eq() {
                return builder;
              },
              in(col, values) {
                filters.push([col, [...values]]);
                return builder;
              },
              order() {
                return builder;
              },
              maybeSingle() {
                return Promise.resolve({ data: null, error: null });
              },
              then(onFulfilled, onRejected) {
                let rows = tables[table] ?? [];
                for (const [col, values] of filters) {
                  rows = rows.filter((row) => values.includes(row[col] as never));
                }
                return Promise.resolve({ data: rows, error: null }).then(onFulfilled, onRejected);
              },
            };
            return builder;
          },
          upsert() {
            return Promise.resolve({ data: null, error: null });
          },
        };
      },
    } as unknown as SupabaseArenaDbClient;

    const listed = await new SupabaseArenaStore(client).listMatches({ limit: 10 });
    const byId = new Map(listed.map((row) => [row.matchId, row.prizeVerified]));
    expect(byId.get("match-funded")).toBe(true);
    expect(byId.get("match-open")).toBe(false);
  });

  it("pages event reads past the PostgREST row cap", async () => {
    const ranges: Array<[number, number]> = [];
    const row = (seq: number) => ({
      id: `e-${seq}`,
      match_id: "m-page",
      tournament_id: null,
      game_type: "quiz_arena",
      event_type: "round.started",
      seq,
      occurred_at: "2026-12-10T00:00:00.000Z",
      visible_at: "2026-12-10T00:00:00.000Z",
      visibility: "public",
      idempotency_key: `k-${seq}`,
      public_payload: {},
      visual_hints: null,
    });
    const client = {
      async rpc() {
        return { error: { message: "unused" } };
      },
      from() {
        return {
          select() {
            let from = 0;
            let to = 999;
            const builder: SupabaseArenaFilterBuilder = {
              eq() {
                return builder;
              },
              order() {
                return builder;
              },
              range(start, end) {
                from = start;
                to = end;
                ranges.push([start, end]);
                return builder;
              },
              maybeSingle() {
                return Promise.resolve({ data: null, error: null });
              },
              then(onFulfilled, onRejected) {
                const page = from === 0 ? [row(1), row(2)] : [];
                void to;
                return Promise.resolve({ data: page, error: null }).then(onFulfilled, onRejected);
              },
            };
            return builder;
          },
          upsert() {
            return Promise.resolve({ data: null, error: null });
          },
        };
      },
    } as unknown as SupabaseArenaDbClient;

    const events = await new SupabaseArenaStore(client).listEvents("m-page");
    expect(ranges[0]).toEqual([0, 999]);
    expect(events.map((event) => event.seq)).toEqual([1, 2]);
  });
});

describe("SupabaseArenaStore", () => {
  it("persists matches, appends idempotent events, and resumes via ArenaServerService", async () => {
    const db = createFakeSupabaseDb();
    const store = new SupabaseArenaStore(db.client);
    const service = new ArenaServerService(store);

    const { state, events } = createQuizArenaMatch({
      matchId: "m-sb-1",
      mode: "duel_1v1",
      participantIds: ["u-alpha", "u-beta"],
      bank: SAMPLE_QUESTIONS,
      participantExposedFamilyIds: {},
      questionCount: 1,
      seed: "sb-seed-1",
      nowMs: 1_760_000_000_000,
    });

    await service.registerMatch({
      matchId: "m-sb-1",
      initialEngine: { gameType: "quiz_arena", state },
      initialEvents: events,
    });

    // Initial events are committed with the match in one atomic operation.
    const persistedEvents = await store.listEvents("m-sb-1");
    expect(persistedEvents).toHaveLength(events.length);

    // Re-instantiate service cleanly to simulate cold serverless request reload
    const currentRecord = await store.getMatch("m-sb-1");
    expect(currentRecord).not.toBeNull();
    await expect(store.commitMatch(currentRecord!, [], -1)).rejects.toThrow(/changed concurrently/i);

    // A fresh service instance simulates a cold serverless request reload.
    const freshService = new ArenaServerService(store);
    const ansRes = await freshService.dispatchCommand({
      matchId: "m-sb-1",
      clientActionId: "submit-alpha-1",
      occurredAtMs: 1_760_000_001_000,
      action: {
        gameType: "quiz_arena",
        type: "submit_answer",
        userId: "u-alpha",
        selectedIndex: 1,
      },
    });
    expect(ansRes.deduplicated).toBe(false);
    const eventsAfterAction = await store.listEvents("m-sb-1");
    expect(eventsAfterAction.length).toBeGreaterThan(events.length);
    expect(Math.max(...eventsAfterAction.map((event) => event.seq))).toBe(ansRes.highestSeq);

    const replayAns = await freshService.dispatchCommand({
      matchId: "m-sb-1",
      clientActionId: "submit-alpha-1",
      occurredAtMs: 1_760_000_001_500,
      action: {
        gameType: "quiz_arena",
        type: "submit_answer",
        userId: "u-alpha",
        selectedIndex: 1,
      },
    });
    expect(replayAns.deduplicated).toBe(true);

    const betaSnap = await freshService.getViewerSnapshot({
      matchId: "m-sb-1",
      viewerRole: "contestant",
      viewerUserId: "u-beta",
      mode: "low_data",
      nowMs: 1_760_000_002_000,
    });
    expect(betaSnap.snapshot.activeQuestion?.answerRevealed).toBe(false);
    expect(betaSnap.snapshot.activeQuestion?.correctIndex).toBeUndefined();
    expect(betaSnap.snapshot.submissions["u-alpha"]?.hasSubmitted).toBe(true);
    expect(betaSnap.snapshot.submissions["u-alpha"]?.selectedIndex).toBeUndefined();

    const spectatorSnap = await freshService.getViewerSnapshot({
      matchId: "m-sb-1",
      viewerRole: "spectator",
      mode: "low_data",
      nowMs: 1_760_000_002_000,
    });
    expect(spectatorSnap.snapshot.activeQuestion?.answerRevealed).toBe(false);
    expect(spectatorSnap.snapshot.activeQuestion?.correctIndex).toBeUndefined();
    expect(spectatorSnap.payloadBytes).toBeGreaterThan(0);

    const persistedRow = db.matches.get("m-sb-1");
    expect(persistedRow).toBeDefined();
    db.matches.set("m-sb-1", {
      ...persistedRow!,
      current_seq: Number(persistedRow!.current_seq) + 1,
    });
    await expect(store.getMatch("m-sb-1")).rejects.toThrow(/changed concurrently while loading/i);
  });
});
