import { describe, expect, it, vi } from "vitest";
import { ArenaServerService, InMemoryArenaStore } from "@/lib/arena/server-service";

const { arenaService, supabaseAuthUser } = vi.hoisted(() => ({
  arenaService: { current: null as ArenaServerService | null },
  supabaseAuthUser: { id: "u-ben" },
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      getUser: async () => ({ data: { user: supabaseAuthUser } }),
    },
  }),
}));

vi.mock("@/lib/arena/http-handlers", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/arena/http-handlers")>();
  return {
    ...actual,
    getRuntimeArenaService: () => {
      if (!arenaService.current) throw new Error("missing test service");
      return arenaService.current;
    },
  };
});

vi.mock("@/lib/automation-auth", () => {
  const participants = [{ user_id: "u-ada", joined_at: "2026-12-18T10:00:00Z" }];
  return {
    createServiceRoleClient: () => ({
      from: (table: string) => {
        if (table === "trc_challenges") {
          const challenge = {
            id: "ch-dz-1",
            token: "tok-dz-1",
            creator_user_id: "u-ada",
            game_type: "drop_zone",
            mode: "drop_zone_1v1",
            challenge_type: "open",
            target_user_id: null,
            max_players: 2,
            entry_fee_trc: 0,
            status: "open",
            arena_match_id: null,
            expires_at: new Date(Date.now() + 60_000).toISOString(),
          };
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: challenge, error: null }),
              }),
            }),
            update: () => ({
              eq: () =>
                Object.assign(Promise.resolve({ error: null }), {
                  eq: () => ({
                    select: () => ({
                      maybeSingle: async () => ({ data: { id: challenge.id }, error: null }),
                    }),
                  }),
                }),
            }),
          };
        }
        if (table === "trc_dm_blocks") {
          return {
            select: () => ({
              or: () => ({
                limit: async () => ({ data: [], error: null }),
              }),
            }),
          };
        }
        if (table === "trc_challenge_participants") {
          return {
            select: () => ({
              eq: () => ({
                order: async () => ({
                  data: [...participants],
                  error: null,
                }),
              }),
            }),
            insert: async (row: { user_id: string }) => {
              participants.push({ user_id: row.user_id, joined_at: "2026-12-18T10:01:00Z" });
              return { error: null };
            },
            delete: () => ({
              eq: () => ({ eq: async () => ({ error: null }) }),
            }),
          };
        }
        if (table === "profiles") {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({ data: { id: "u-ada" }, error: null }),
              }),
              in: async () => ({
                data: [
                  { id: "u-ada", display_name: "Ada Obi", username: "ada", avatar_url: null },
                  { id: "u-ben", display_name: "Ben Okafor", username: "ben", avatar_url: null },
                ],
                error: null,
              }),
            }),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      },
      rpc: async () => ({ error: null }),
    }),
  };
});

import { POST } from "./route";

describe("POST /api/challenges/[token]/accept for drop_zone", () => {
  it("registers a live 2-player ranked Drop Zone match rather than Quiz Arena", async () => {
    arenaService.current = new ArenaServerService(new InMemoryArenaStore());
    const res = await POST(
      new Request("http://localhost/api/challenges/tok-dz-1/accept", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ confirmedEntryFee: true }),
      }),
      { params: Promise.resolve({ token: "tok-dz-1" }) },
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok?: boolean; status?: string; matchId?: string; redirectTo?: string };
    expect(body.ok).toBe(true);
    expect(body.status).toBe("started");
    expect(body.matchId).toBeTruthy();
    expect(body.redirectTo).toBe(`/arena/${body.matchId}`);

    const record = await arenaService.current.getMatchRecord(body.matchId!);
    expect(record?.gameType).toBe("drop_zone");
    if (record?.engine.gameType !== "drop_zone") throw new Error("Expected drop_zone match");
    expect(record.engine.state.mode).toBe("public");
    expect(record.engine.state.ranked).toBe(true);
    expect(record.engine.state.status).toBe("live");
    expect(record.engine.state.openSeat).toBe(false);
    expect(record.engine.state.seats.map((s) => s.playerId)).toEqual(["u-ada", "u-ben"]);
  });
});
