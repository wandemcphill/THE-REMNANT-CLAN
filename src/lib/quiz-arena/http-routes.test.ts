import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { InMemoryQuizArenaStore } from "./memory-store";
import {
  buildQuizArenaRuntime,
  resetQuizArenaRuntimeForTests,
} from "./runtime";

let currentMockAuth: {
  userId: string | null;
  displayName: string | null;
  isStaff: boolean;
  isAdmin: boolean;
} = {
  userId: null,
  displayName: null,
  isStaff: false,
  isAdmin: false,
};

let currentAdminRole: string | null = null;

vi.mock("@/lib/quiz-arena/runtime", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./runtime")>();
  return {
    ...actual,
    resolveQuizArenaAuth: vi.fn(async () => currentMockAuth),
  };
});

vi.mock("@/lib/supabase/server", () => ({
  createClient: vi.fn(async () => ({
    auth: {
      getUser: async () => ({
        data: {
          user: currentMockAuth.userId ? { id: currentMockAuth.userId } : null,
        },
      }),
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: currentAdminRole ? { role: currentAdminRole } : null,
          }),
        }),
      }),
    }),
  })),
}));

vi.mock("@/lib/automation-auth", () => ({
  createServiceRoleClient: vi.fn(() => null),
}));

import { GET as getMe } from "@/app/api/quiz-arena/me/route";
import { POST as postCosmetics } from "@/app/api/quiz-arena/profile/cosmetics/route";
import { POST as postSoloStart } from "@/app/api/quiz-arena/solo/start/route";
import { POST as postSoloReveal } from "@/app/api/quiz-arena/solo/reveal/route";
import { POST as postSoloAnswer } from "@/app/api/quiz-arena/solo/answer/route";
import {
  GET as listTournaments,
  POST as createTournament,
} from "@/app/api/quiz-arena/tournaments/route";
import { GET as getTournamentBySlug } from "@/app/api/quiz-arena/tournaments/[slug]/route";
import { POST as joinTournament } from "@/app/api/quiz-arena/tournaments/[slug]/join/route";
import { POST as manageRoomCode } from "@/app/api/quiz-arena/tournaments/[slug]/code/route";
import { POST as spectateTournament } from "@/app/api/quiz-arena/tournaments/[slug]/spectate/route";
import { POST as lifecycleTournament } from "@/app/api/quiz-arena/tournaments/[slug]/lifecycle/route";
import { GET as getMatch } from "@/app/api/quiz-arena/matches/[matchId]/route";
import { POST as postMatchAction } from "@/app/api/quiz-arena/matches/[matchId]/actions/route";
import {
  GET as getAdminOverview,
  POST as postAdminAction,
} from "@/app/api/admin/quiz-arena/route";
import { getPrivateQuestionById } from "./question-service";

function jsonReq(url: string, body?: unknown, method = "POST") {
  return new Request(url, {
    method,
    headers: { "content-type": "application/json", "x-forwarded-for": "127.0.0.10" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

describe("TRC Quiz Arena Next.js HTTP API Routes (Multi-Account + AuthZ + Security)", () => {
  let store: InMemoryQuizArenaStore;

  beforeAll(() => {
    // Runtime wired per test
  });

  afterAll(() => {
    resetQuizArenaRuntimeForTests(null);
  });

  beforeEach(() => {
    store = new InMemoryQuizArenaStore({ withMockLedger: false });
    store.seedUser("acct-a", "Fliptrybe_TRC");
    store.seedUser("acct-b", "Chidinma_TRC");
    store.seedUser("acct-spec", "SpectatorUser");
    store.seedUser("acct-staff", "TrcModerator");
    store.seedUser("acct-admin", "MumcyImisi");
    const rt = buildQuizArenaRuntime(store);
    resetQuizArenaRuntimeForTests(rt);
    currentMockAuth = { userId: null, displayName: null, isStaff: false, isAdmin: false };
    currentAdminRole = null;
  });

  it("enforces canonical TRC identity, rejects name overrides & locked cosmetics, and runs solo without answer leaks", async () => {
    // Guest cannot save account cosmetics or create tournament
    const gCos = await postCosmetics(
      jsonReq("http://localhost/api/quiz-arena/profile/cosmetics", { avatarId: "adaeze" })
    );
    expect(gCos.status).toBe(401);

    const gMe = await (await getMe()).json();
    expect(gMe.authenticated).toBe(false);
    expect(gMe.identity.displayName).toBe("Guest Player");
    expect(gMe.hosts.length).toBe(4);
    expect(gMe.compliance.paidEntryEnabled).toBe(false);

    // Sign in Account A
    currentMockAuth = { userId: "acct-a", displayName: "Fliptrybe_TRC", isStaff: false, isAdmin: false };
    const aMe = await (await getMe()).json();
    expect(aMe.authenticated).toBe(true);
    expect(aMe.identity.displayName).toBe("Fliptrybe_TRC");

    // Attempted custom username spoof rejected 400 NAME_IMMUTABLE
    const nameSpoof = await postCosmetics(
      jsonReq("http://localhost/api/quiz-arena/profile/cosmetics", { displayName: "FakeAlias" })
    );
    expect(nameSpoof.status).toBe(400);

    // Attempted locked outfit rejected 403
    const lockedOutfit = await postCosmetics(
      jsonReq("http://localhost/api/quiz-arena/profile/cosmetics", { outfitId: "royal-purple-studio" })
    );
    expect(lockedOutfit.status).toBe(403);

    // Valid avatar + host preference saves cleanly
    const validCos = await postCosmetics(
      jsonReq("http://localhost/api/quiz-arena/profile/cosmetics", {
        avatarId: "tunde",
        preferredHostId: "ngozi",
      })
    );
    expect(validCos.status).toBe(200);
    const validCosJson = await validCos.json();
    expect(validCosJson.profile.avatarId).toBe("tunde");
    expect(validCosJson.profile.preferredHostId).toBe("ngozi");

    // Solo Risk & Reward session never leaks correctIndex before commit
    const soloStartRes = await postSoloStart(
      jsonReq("http://localhost/api/quiz-arena/solo/start", {
        mode: "solo",
        competitiveMode: "RISK_REWARD",
        category: "countries",
        difficulty: "easy",
        count: 5,
        seed: 555,
      })
    );
    expect(soloStartRes.status).toBe(200);
    const soloStart = await soloStartRes.json();
    expect(soloStart.questions.length).toBe(5);
    expect(soloStart.questions[0].correctIndex).toBeUndefined();

    const revRes = await postSoloReveal(
      jsonReq("http://localhost/api/quiz-arena/solo/reveal", {
        sessionId: soloStart.sessionId,
        questionIds: [soloStart.questions[0].id, soloStart.questions[1].id],
      })
    );
    expect(revRes.status).toBe(200);

    // Skip Q0 -> 0 delta; Answer Q1 wrong -> -150
    const skipRes = await (
      await postSoloAnswer(
        jsonReq("http://localhost/api/quiz-arena/solo/answer", {
          sessionId: soloStart.sessionId,
          questionId: soloStart.questions[0].id,
          selectedOptionIndex: null,
          skipped: true,
          elapsedMs: 1200,
        })
      )
    ).json();
    expect(skipRes.outcome).toBe("skipped");
    expect(skipRes.pointsDelta).toBe(0);

    const q1Real = getPrivateQuestionById(soloStart.questions[1].id)!;
    const wrongAns = await (
      await postSoloAnswer(
        jsonReq("http://localhost/api/quiz-arena/solo/answer", {
          sessionId: soloStart.sessionId,
          questionId: soloStart.questions[1].id,
          selectedOptionIndex: (q1Real.correctIndex + 1) % 4,
          elapsedMs: 2500,
        })
      )
    ).json();
    expect(wrongAns.outcome).toBe("incorrect");
    expect(wrongAns.pointsDelta).toBe(-150);
    expect(wrongAns.correctIndex).toBe(q1Real.correctIndex);
  });

  it("drives end-to-end locked 6-digit multiplayer tournament + read-only spectator over HTTP routes", async () => {
    // 1. Account A creates a locked public 1v1 Risk & Reward room
    currentMockAuth = { userId: "acct-a", displayName: "Fliptrybe_TRC", isStaff: false, isAdmin: false };
    const createRes = await createTournament(
      jsonReq("http://localhost/api/quiz-arena/tournaments", {
        settings: {
          title: "HTTP Locked Championship",
          description: "Dual-session HTTP multiplayer room.",
          category: "countries",
          artworkTheme: "royal-gold",
          officialHostId: "amina",
          competitiveMode: "RISK_REWARD",
          matchFormat: 2,
          advancingPerMatch: 1,
          maxCapacity: 2,
          difficulty: "standard",
          questionsPerMatch: 3,
          responseDeadlineSeconds: 30,
          aiLevel: "contender",
          launchMode: "MANUAL",
          scheduledStartIso: new Date(Date.now() + 3600_000).toISOString(),
          registrationDeadlineIso: new Date(Date.now() + 1800_000).toISOString(),
          checkInWindowMinutes: 10,
          visibility: "PUBLIC",
          isRoomLocked: true,
          roomCode: null,
          allowSpectators: true,
          allowSpectatorsWithoutCode: true,
          entryType: "FREE",
          entryFeeCoins: 0,
          prizeDistribution: {
            preset: "WINNER_TAKES_ALL",
            tiers: [{ rank: 1, label: "Champion", percentage: 100 }],
          },
        },
      })
    );
    expect(createRes.status).toBe(201);
    const created = await createRes.json();
    const slug = created.tournament.inviteSlug;
    const roomCode = created.revealedOneTimeRoomCode;
    expect(roomCode).toMatch(/^\d{6}$/);

    // Directory never leaks room code
    currentMockAuth = { userId: "acct-b", displayName: "Chidinma_TRC", isStaff: false, isAdmin: false };
    const dirJson = await (
      await listTournaments(new Request("http://localhost/api/quiz-arena/tournaments"))
    ).json();
    expect(JSON.stringify(dirJson)).not.toContain(roomCode);

    // Account B tries wrong code -> 403, then joins with real 6-digit code
    const wrongCode = roomCode === "000001" ? "000002" : "000001";
    const badJoin = await joinTournament(
      jsonReq(`http://localhost/api/quiz-arena/tournaments/${slug}/join`, { roomCode: wrongCode }),
      { params: Promise.resolve({ slug }) }
    );
    expect(badJoin.status).toBe(403);

    const goodJoin = await joinTournament(
      jsonReq(`http://localhost/api/quiz-arena/tournaments/${slug}/join`, { roomCode }),
      { params: Promise.resolve({ slug }) }
    );
    expect(goodJoin.status).toBe(200);

    // Read-only spectator (unauthenticated or separate account) watches locked room without code
    currentMockAuth = { userId: "acct-spec", displayName: "SpectatorUser", isStaff: false, isAdmin: false };
    const specJoin = await spectateTournament(
      jsonReq(`http://localhost/api/quiz-arena/tournaments/${slug}/spectate`, {}),
      { params: Promise.resolve({ slug }) }
    );
    expect(specJoin.status).toBe(200);
    const specJson = await specJoin.json();
    expect(specJson.allowed).toBe(true);

    // Non-organizer Account B cannot rotate code or launch tournament -> 403
    currentMockAuth = { userId: "acct-b", displayName: "Chidinma_TRC", isStaff: false, isAdmin: false };
    const bRot = await manageRoomCode(
      jsonReq(`http://localhost/api/quiz-arena/tournaments/${slug}/code`, { action: "rotate" }),
      { params: Promise.resolve({ slug }) }
    );
    expect(bRot.status).toBe(403);

    // Organizer A launches tournament
    currentMockAuth = { userId: "acct-a", displayName: "Fliptrybe_TRC", isStaff: false, isAdmin: false };
    const launchRes = await lifecycleTournament(
      jsonReq(`http://localhost/api/quiz-arena/tournaments/${slug}/lifecycle`, { action: "start" }),
      { params: Promise.resolve({ slug }) }
    );
    expect(launchRes.status).toBe(200);
    const launched = await launchRes.json();
    const matchId = launched.tournament.bracket.rounds[0].matches[0].id;

    // Spectator GET /matches/:id omits correctIndex AND POST .../actions returns 403!
    currentMockAuth = { userId: "acct-spec", displayName: "SpectatorUser", isStaff: false, isAdmin: false };
    const specViewRes = await getMatch(
      new Request(`http://localhost/api/quiz-arena/matches/${matchId}?spectator=1`),
      { params: Promise.resolve({ matchId }) }
    );
    expect(specViewRes.status).toBe(200);
    const specView = await specViewRes.json();
    expect(specView.view.viewerRole).toBe("spectator");
    expect(specView.view.standard.currentQuestion.correctIndex).toBeUndefined();

    const specMutate = await postMatchAction(
      jsonReq(`http://localhost/api/quiz-arena/matches/${matchId}/actions`, {
        action: { type: "submit_answer", selectedOptionIndex: 0 },
      }),
      { params: Promise.resolve({ matchId }) }
    );
    expect(specMutate.status).toBe(403);

    // Play 3 questions between Account A (+200/correct) and Account B (skip = 0)
    for (let i = 0; i < 3; i++) {
      currentMockAuth = { userId: "acct-a", displayName: "Fliptrybe_TRC", isStaff: false, isAdmin: false };
      const aState = await (
        await getMatch(new Request(`http://localhost/api/quiz-arena/matches/${matchId}`), {
          params: Promise.resolve({ matchId }),
        })
      ).json();
      const qId = aState.view.standard.currentQuestion.id;
      const realQ = getPrivateQuestionById(qId)!;

      const aAns = await postMatchAction(
        jsonReq(`http://localhost/api/quiz-arena/matches/${matchId}/actions`, {
          clientActionId: `http-a-${i}`,
          action: { type: "submit_answer", selectedOptionIndex: realQ.correctIndex },
        }),
        { params: Promise.resolve({ matchId }) }
      );
      expect(aAns.status).toBe(200);

      currentMockAuth = { userId: "acct-b", displayName: "Chidinma_TRC", isStaff: false, isAdmin: false };
      const bSkip = await postMatchAction(
        jsonReq(`http://localhost/api/quiz-arena/matches/${matchId}/actions`, {
          clientActionId: `http-b-${i}`,
          action: { type: "skip" },
        }),
        { params: Promise.resolve({ matchId }) }
      );
      expect(bSkip.status).toBe(200);
      const bSkipJson = await bSkip.json();
      expect(bSkipJson.view.standard.subPhase).toBe("REVEALED");
      expect(bSkipJson.view.standard.currentQuestion.correctIndex).toBe(realQ.correctIndex);

      const nextRes = await postMatchAction(
        jsonReq(`http://localhost/api/quiz-arena/matches/${matchId}/actions`, {
          clientActionId: `http-next-${i}`,
          action: { type: "next_question" },
        }),
        { params: Promise.resolve({ matchId }) }
      );
      expect(nextRes.status).toBe(200);
    }

    // Verify tournament completed & champion crowned via GET by slug
    const doneRes = await getTournamentBySlug(
      new Request(`http://localhost/api/quiz-arena/tournaments/${slug}`),
      { params: Promise.resolve({ slug }) }
    );
    const doneJson = await doneRes.json();
    expect(doneJson.tournament.status).toBe("COMPLETED");
    expect(doneJson.tournament.result.champion.id).toBe("acct-a");
    expect(doneJson.tournament.result.champion.displayName).toBe("Fliptrybe_TRC");
  });

  it("gates /api/admin/quiz-arena strictly by clan_staff/clan_admin roles", async () => {
    // Member denied
    currentMockAuth = { userId: "acct-a", displayName: "Fliptrybe_TRC", isStaff: false, isAdmin: false };
    currentAdminRole = "member";
    expect((await getAdminOverview()).status).toBe(403);

    // Moderator (staff) can read overview, cannot mutate admin commission/grants
    currentMockAuth = { userId: "acct-staff", displayName: "TrcModerator", isStaff: true, isAdmin: false };
    currentAdminRole = "moderator";
    expect((await getAdminOverview()).status).toBe(200);
    expect(
      (
        await postAdminAction(
          jsonReq("http://localhost/api/admin/quiz-arena", {
            action: "update_settings",
            platformFeeBps: 1500,
          })
        )
      ).status
    ).toBe(403);

    // Admin (mumcy_imisi) can update commission bps cleanly
    currentMockAuth = { userId: "acct-admin", displayName: "MumcyImisi", isStaff: true, isAdmin: true };
    currentAdminRole = "mumcy_imisi";
    const upd = await postAdminAction(
      jsonReq("http://localhost/api/admin/quiz-arena", {
        action: "update_settings",
        platformFeeBps: 1250,
      })
    );
    expect(upd.status).toBe(200);
    expect((await upd.json()).settings.platformFeeBps).toBe(1250);
  });
});
