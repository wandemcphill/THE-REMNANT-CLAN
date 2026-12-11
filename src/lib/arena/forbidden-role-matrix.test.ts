import { describe, expect, it } from "vitest";
import {
  ALL_CLAN_ROLES,
  roleMeetsPrivilege,
} from "@/lib/auth/api-role-gates";
import {
  createArenaHttpHandlers,
  type ArenaRequestAuth,
} from "@/lib/arena/http-handlers";
import { NAIJA_QUIZ_SEED_PACK } from "@/lib/arena/question-bank-naija-seed";
import {
  ArenaServerService,
  InMemoryArenaStore,
} from "@/lib/arena/server-service";
import { createQuizArenaMatch } from "@/lib/games/quiz-arena";
import type { ClanRole } from "@/types/database";

function authForRole(role: ClanRole | null): ArenaRequestAuth {
  if (!role) return { userId: null, isStaff: false };
  // Production resolveNextRequestArenaAuth uses isClanAdmin → clan_admin privilege.
  return {
    userId: `user-${role}`,
    isStaff: roleMeetsPrivilege(role, "clan_admin"),
  };
}

describe("Arena staff create — forbidden-role HTTP matrix", () => {
  const { state, events } = createQuizArenaMatch({
    matchId: "matrix-m-1",
    mode: "duel_1v1",
    participantIds: ["u-alpha", "u-beta"],
    participantExposedFamilyIds: {},
    bank: NAIJA_QUIZ_SEED_PACK,
    questionCount: 1,
    seed: "matrix-seed",
    nowMs: 1_760_000_000_000,
  });

  const createBody = {
    matchId: "matrix-m-1",
    initialEngine: { gameType: "quiz_arena" as const, state },
    initialEvents: events,
  };

  it("returns 401 when unauthenticated", async () => {
    const handlers = createArenaHttpHandlers({
      service: new ArenaServerService(new InMemoryArenaStore()),
      resolveAuth: async () => authForRole(null),
      serverRngSalt: "test-salt",
    });
    const res = await handlers.createMatch(
      new Request("http://localhost/api/arena/matches", {
        method: "POST",
        body: JSON.stringify(createBody),
      })
    );
    expect(res.status).toBe(401);
  });

  it.each(ALL_CLAN_ROLES)(
    "role %s createMatch status matches clan_admin privilege",
    async (role) => {
      const service = new ArenaServerService(new InMemoryArenaStore());
      const handlers = createArenaHttpHandlers({
        service,
        resolveAuth: async () => authForRole(role),
        serverRngSalt: "test-salt",
      });

      const body = {
        ...createBody,
        matchId: `matrix-${role}`,
      };
      const res = await handlers.createMatch(
        new Request("http://localhost/api/arena/matches", {
          method: "POST",
          body: JSON.stringify(body),
        })
      );

      if (roleMeetsPrivilege(role, "clan_admin")) {
        expect(res.status).toBe(201);
      } else {
        expect(res.status).toBe(403);
        const payload = await res.json();
        expect(payload.error).toMatch(/staff/i);
      }
    }
  );

  it("denies ordinary moderators (staff desk ≠ Arena create staff)", async () => {
    const handlers = createArenaHttpHandlers({
      service: new ArenaServerService(new InMemoryArenaStore()),
      resolveAuth: async () => authForRole("moderator"),
      serverRngSalt: "test-salt",
    });
    const res = await handlers.createMatch(
      new Request("http://localhost/api/arena/matches", {
        method: "POST",
        body: JSON.stringify({ ...createBody, matchId: "matrix-mod" }),
      })
    );
    expect(res.status).toBe(403);
  });
});
