import { describe, expect, it, vi } from "vitest";
import {
  createArenaQueueHandlers,
  type QueueServiceDbLike,
  type QueueTicketRow,
} from "@/lib/arena/queue-http";
import { ArenaServerService, InMemoryArenaStore } from "@/lib/arena/server-service";

function createFakeQueueDb(initial?: {
  tickets?: QueueTicketRow[];
  activeMatchByUser?: Record<string, string | null>;
  claimResult?: boolean;
  deleteError?: string | null;
  restoreReject2Arg?: boolean;
}) {
  const tickets = new Map<string, QueueTicketRow>();
  for (const row of initial?.tickets ?? []) {
    tickets.set(row.user_id, { ...row });
  }
  const activeMatchByUser = new Map<string, string | null>(
    Object.entries(initial?.activeMatchByUser ?? {})
  );
  const rpcCalls: Array<{ fn: string; args?: Record<string, unknown> }> = [];
  const upsertCalls: Array<Record<string, unknown>> = [];
  const deleteCalls: string[] = [];

  const db: QueueServiceDbLike = {
    rpc: async (fn, args) => {
      rpcCalls.push({ fn, args });
      if (fn === "trc_arena_active_queue_match") {
        const uid = String(args?.p_user_id ?? "");
        return { data: activeMatchByUser.get(uid) ?? null, error: null };
      }
      if (fn === "trc_arena_prune_stale_queue_tickets") {
        return { data: 0, error: null };
      }
      if (fn === "trc_arena_claim_queue_group") {
        if (initial?.claimResult === false) {
          return { data: false, error: null };
        }
        const members = (args?.p_members ?? []) as Array<{
          user_id: string;
          enqueued_at: string;
        }>;
        const matchId = String(args?.p_match_id ?? "");
        for (const m of members) {
          const existing = tickets.get(m.user_id);
          if (!existing || existing.enqueued_at !== m.enqueued_at) {
            return { data: false, error: null };
          }
        }
        for (const m of members) {
          tickets.delete(m.user_id);
          activeMatchByUser.set(m.user_id, matchId);
        }
        return { data: true, error: null };
      }
      if (fn === "trc_arena_restore_queue_group") {
        if (initial?.restoreReject2Arg && args && "p_match_id" in args) {
          return {
            data: null,
            error: {
              message:
                "function public.trc_arena_restore_queue_group(jsonb, uuid) does not exist",
            },
          };
        }
        const members = (args?.p_members ?? []) as QueueTicketRow[];
        const targetMatchId = typeof args?.p_match_id === "string" ? args.p_match_id : null;
        for (const m of members) {
          if (!targetMatchId || activeMatchByUser.get(m.user_id) === targetMatchId) {
            activeMatchByUser.delete(m.user_id);
          }
          tickets.set(m.user_id, { ...m });
        }
        return { data: null, error: null };
      }
      return { data: null, error: null };
    },
    from: (table) => ({
      select: () => ({
        eq: (col1: string, val1: unknown) => ({
          maybeSingle: async () => {
            if (table === "trc_arena_queue_tickets" && col1 === "user_id") {
              const row = tickets.get(String(val1)) ?? null;
              return { data: row, error: null };
            }
            return { data: null, error: null };
          },
          eq: (col2: string, val2: unknown) => ({
            order: () => ({
              limit: async (n: number) => {
                const list = [...tickets.values()]
                  .filter(
                    (row) =>
                      (col1 !== "mode" || row.mode === val1) &&
                      (col2 !== "collection_id" || row.collection_id === val2)
                  )
                  .sort((a, b) => Date.parse(a.enqueued_at) - Date.parse(b.enqueued_at))
                  .slice(0, n);
                return { data: list, error: null };
              },
            }),
          }),
        }),
      }),
      upsert: async (values) => {
        upsertCalls.push(values);
        const row = values as unknown as QueueTicketRow;
        tickets.set(row.user_id, { ...row });
        return { data: row, error: null };
      },
      delete: () => ({
        eq: async (_col, val) => {
          deleteCalls.push(String(val));
          if (initial?.deleteError) {
            return { error: { message: initial.deleteError } };
          }
          tickets.delete(String(val));
          return { error: null };
        },
      }),
    }),
  };

  return { db, tickets, activeMatchByUser, rpcCalls, upsertCalls, deleteCalls };
}

describe("Arena queue HTTP handlers", () => {
  it("returns consistent 503 across GET, POST, and DELETE when arena service is gated off", async () => {
    const fake = createFakeQueueDb();
    const handlers = createArenaQueueHandlers({
      resolveAuth: async () => ({ userId: "u1", isStaff: false }),
      getService: () => {
        throw new Error("Arena database storage is disabled.");
      },
      getDb: () => fake.db,
      getRngSalt: () => "salt-123",
    });

    const getRes = await handlers.GET();
    const postRes = await handlers.POST(
      new Request("http://localhost/api/arena/queue", {
        method: "POST",
        body: JSON.stringify({ mode: "duel_1v1" }),
      })
    );
    const delRes = await handlers.DELETE();

    expect(getRes.status).toBe(503);
    expect(postRes.status).toBe(503);
    expect(delRes.status).toBe(503);
    expect(fake.upsertCalls).toHaveLength(0);
  });

  it("fails closed on missing TRC_ARENA_RNG_SALT before inserting any queue ticket", async () => {
    const fake = createFakeQueueDb();
    const service = new ArenaServerService(new InMemoryArenaStore());
    const handlers = createArenaQueueHandlers({
      resolveAuth: async () => ({ userId: "u1", isStaff: false }),
      getService: () => service,
      getDb: () => fake.db,
      getRngSalt: () => "   ",
    });

    const res = await handlers.POST(
      new Request("http://localhost/api/arena/queue", {
        method: "POST",
        body: JSON.stringify({ mode: "duel_1v1" }),
      })
    );
    expect(res.status).toBe(503);
    expect(fake.upsertCalls).toHaveLength(0);
    expect(fake.tickets.size).toBe(0);
  });

  it("drains a stranded ready pair on GET poll instead of deadlocking forever", async () => {
    const t1 = "2026-12-11T10:00:00.000Z";
    const t2 = "2026-12-11T10:00:01.000Z";
    const fake = createFakeQueueDb({
      tickets: [
        { user_id: "u1", mode: "duel_1v1", collection_id: "global", rating: 1000, enqueued_at: t1 },
        { user_id: "u2", mode: "duel_1v1", collection_id: "global", rating: 1000, enqueued_at: t2 },
      ],
    });
    const service = new ArenaServerService(new InMemoryArenaStore());
    const handlers = createArenaQueueHandlers({
      resolveAuth: async () => ({ userId: "u1", isStaff: false }),
      getService: () => service,
      getDb: () => fake.db,
      getRngSalt: () => "server-salt",
      nowMs: () => Date.parse("2026-12-11T10:00:05.000Z"),
      newMatchId: () => "match-drained-1",
    });

    const res = await handlers.GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      status: "matched",
      matchId: "match-drained-1",
    });
    const record = await service.getMatchRecord("match-drained-1");
    expect(record?.status).toBe("live");
    expect(fake.tickets.size).toBe(0);
  });

  it("drains a stranded earlier pair when a 3rd player POSTs to the same bucket", async () => {
    const t1 = "2026-12-11T10:00:00.000Z";
    const t2 = "2026-12-11T10:00:01.000Z";
    const fake = createFakeQueueDb({
      tickets: [
        { user_id: "u1", mode: "duel_1v1", collection_id: "global", rating: 1000, enqueued_at: t1 },
        { user_id: "u2", mode: "duel_1v1", collection_id: "global", rating: 1000, enqueued_at: t2 },
      ],
    });
    const service = new ArenaServerService(new InMemoryArenaStore());
    const handlers = createArenaQueueHandlers({
      resolveAuth: async () => ({ userId: "u3", isStaff: false }),
      getService: () => service,
      getDb: () => fake.db,
      getRngSalt: () => "server-salt",
      nowMs: () => Date.parse("2026-12-11T10:00:05.000Z"),
      newMatchId: () => "match-u1-u2",
    });

    const res = await handlers.POST(
      new Request("http://localhost/api/arena/queue", {
        method: "POST",
        body: JSON.stringify({ mode: "duel_1v1" }),
      })
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { status: string; mode: string };
    expect(body.status).toBe("queued");
    expect(body.mode).toBe("duel_1v1");
    expect(await service.getMatchRecord("match-u1-u2")).not.toBeNull();
    expect(fake.activeMatchByUser.get("u1")).toBe("match-u1-u2");
    expect(fake.activeMatchByUser.get("u2")).toBe("match-u1-u2");
    expect(fake.tickets.has("u3")).toBe(true);
  });

  it("passes p_match_id to trc_arena_restore_queue_group on match creation failure and falls back to 1-arg on old schema", async () => {
    const t1 = "2026-12-11T10:00:00.000Z";
    const fake = createFakeQueueDb({
      tickets: [
        { user_id: "u1", mode: "duel_1v1", collection_id: "global", rating: 1000, enqueued_at: t1 },
      ],
      restoreReject2Arg: true,
    });
    const service = new ArenaServerService(new InMemoryArenaStore());
    vi.spyOn(service, "registerMatch").mockRejectedValueOnce(new Error("db write failed"));

    const handlers = createArenaQueueHandlers({
      resolveAuth: async () => ({ userId: "u2", isStaff: false }),
      getService: () => service,
      getDb: () => fake.db,
      getRngSalt: () => "server-salt",
      nowMs: () => Date.parse("2026-12-11T10:00:05.000Z"),
      newMatchId: () => "match-failed-1",
    });

    const res = await handlers.POST(
      new Request("http://localhost/api/arena/queue", {
        method: "POST",
        body: JSON.stringify({ mode: "duel_1v1" }),
      })
    );
    expect(res.status).toBe(503);
    const restoreCalls = fake.rpcCalls.filter((c) => c.fn === "trc_arena_restore_queue_group");
    expect(restoreCalls).toHaveLength(2);
    expect(restoreCalls[0]?.args).toMatchObject({ p_match_id: "match-failed-1" });
    expect(restoreCalls[1]?.args).not.toHaveProperty("p_match_id");
    expect(fake.tickets.has("u1")).toBe(true);
    expect(fake.tickets.has("u2")).toBe(true);
  });

  it("surfaces DELETE database errors as 500 instead of silently returning idle", async () => {
    const fake = createFakeQueueDb({ deleteError: "permission denied" });
    const service = new ArenaServerService(new InMemoryArenaStore());
    const handlers = createArenaQueueHandlers({
      resolveAuth: async () => ({ userId: "u1", isStaff: false }),
      getService: () => service,
      getDb: () => fake.db,
    });

    const res = await handlers.DELETE();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "permission denied" });
  });

  it("routes quick_match directly into a waiting chase_2p bucket to trigger an instant match", async () => {
    const t1 = "2026-12-11T10:00:00.000Z";
    const fake = createFakeQueueDb({
      tickets: [
        {
          user_id: "u-waiting-chase",
          mode: "chase_2p",
          collection_id: "chase_core",
          rating: 1520,
          enqueued_at: t1,
        },
      ],
    });
    const service = new ArenaServerService(new InMemoryArenaStore());
    const handlers = createArenaQueueHandlers({
      resolveAuth: async () => ({ userId: "u-quick-joiner", isStaff: false }),
      getService: () => service,
      getDb: () => fake.db,
      getRngSalt: () => "server-salt",
      nowMs: () => Date.parse("2026-12-11T10:00:35.000Z"),
      newMatchId: () => "match-instant-chase",
    });

    const res = await handlers.POST(
      new Request("http://localhost/api/arena/queue", {
        method: "POST",
        body: JSON.stringify({ mode: "quick_match" }),
      }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      ok: true,
      status: "matched",
      matchId: "match-instant-chase",
    });
    const created = await service.getMatchRecord("match-instant-chase");
    expect(created?.gameType).toBe("chase");
    expect(created?.status).toBe("live");
  });
});
