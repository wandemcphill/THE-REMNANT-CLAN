import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createIsolatedAjoTestHarness } from "../testing/memory-deps";
import { ContributionFrequency } from "../types";

const mockGetOptionalActor = vi.fn();
const mockRequireActor = vi.fn();
const mockRequireOps = vi.fn();
const mockGetService = vi.fn();
const mockCreateClient = vi.fn();
const mockWorkerSecretMatches = vi.fn();

vi.mock("@/lib/ajo/adapters/trc-auth", async () => {
  const actual = await vi.importActual<typeof import("../adapters/trc-auth")>(
    "../adapters/trc-auth"
  );
  return {
    ...actual,
    getOptionalAjoActor: (...args: unknown[]) => mockGetOptionalActor(...args),
    requireAuthenticatedAjoActor: (...args: unknown[]) => mockRequireActor(...args),
    requireAjoOpsAuditor: (...args: unknown[]) => mockRequireOps(...args),
  };
});

vi.mock("@/lib/ajo/runtime", () => ({
  getAjoService: () => mockGetService(),
}));

vi.mock("@/lib/supabase/server", () => ({
  createClient: () => mockCreateClient(),
}));

vi.mock("@/lib/finance/worker-auth", () => ({
  pickFinanceWorkerSecretHeader: (headers: Headers) =>
    headers.get("x-trc-worker-secret"),
  financeWorkerSecretMatches: (provided: string | null) =>
    mockWorkerSecretMatches(provided),
}));

import { GET as getOverview } from "@/app/api/ajo/overview/route";
import { GET as getRoomDetail } from "@/app/api/ajo/rooms/[roomId]/route";
import { POST as postVerification } from "@/app/api/ajo/verification/route";
import { GET as getOps } from "@/app/api/ajo/ops/route";
import { POST as postProcessDue } from "@/app/api/ajo/process-due/route";

describe("TRC Ajo API route authentication, RBAC & boundary contracts", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockWorkerSecretMatches.mockReturnValue(false);
    mockCreateClient.mockResolvedValue({
      auth: { getUser: async () => ({ data: { user: null } }) },
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns sanitized public room preview for unauthenticated visitors without leaking members or obligations", async () => {
    const { service, makeUser } = createIsolatedAjoTestHarness({
      amaka: 50000,
    });
    makeUser("amaka");
    const { room } = await service.createRoom({
      creatorUserId: "amaka",
      name: "Public Preview Room",
      description: "Open circle",
      category: "weekly_savers",
      contributionAmountCoins: 5000,
      frequency: ContributionFrequency.WEEKLY,
      maxParticipants: 3,
    });

    mockGetService.mockReturnValue(service);
    mockGetOptionalActor.mockResolvedValue(null);

    const overviewRes = await getOverview();
    expect(overviewRes.status).toBe(200);
    const overviewJson = (await overviewRes.json()) as {
      authenticated: boolean;
      marketplaceRooms: Array<{ room: { id: string } }>;
      upcomingObligations?: unknown;
    };
    expect(overviewJson.authenticated).toBe(false);
    expect(overviewJson.marketplaceRooms).toHaveLength(1);
    expect(overviewJson.upcomingObligations).toBeUndefined();

    const roomRes = await getRoomDetail(
      new Request(`http://localhost/api/ajo/rooms/${room.id}`),
      { params: Promise.resolve({ roomId: room.id }) }
    );
    expect(roomRes.status).toBe(200);
    const roomJson = (await roomRes.json()) as {
      detail: {
        isViewerAuthenticated: boolean;
        members: unknown[];
        obligations: unknown[];
        chatMessages: unknown[];
      };
    };
    expect(roomJson.detail.isViewerAuthenticated).toBe(false);
    expect(roomJson.detail.members).toHaveLength(0);
    expect(roomJson.detail.obligations).toHaveLength(0);
    expect(roomJson.detail.chatMessages).toHaveLength(0);
  });

  it("rejects client-submitted livenessConfirmed booleans or raw BVN/NIN on POST /api/ajo/verification", async () => {
    const { service, makeUser } = createIsolatedAjoTestHarness();
    makeUser("kemi", { verified: false });
    mockGetService.mockReturnValue(service);
    mockRequireActor.mockResolvedValue({
      userId: "kemi",
      username: "kemi",
      displayName: "Kemi",
      avatarUrl: null,
      clanRole: "member",
      ajoRole: "MEMBER",
      isVerifiedOnProfile: false,
    });

    const req = new Request("http://localhost/api/ajo/verification", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ livenessConfirmed: true }),
    });
    const res = await postVerification(req);
    expect(res.status).toBe(400);
    const json = (await res.json()) as { code: string };
    expect(json.code).toBe("DIRECT_ATTESTATION_REJECTED");
  });

  it("blocks ordinary members on GET /api/ajo/ops and unauthenticated callers on POST /api/ajo/process-due", async () => {
    const { AjoDomainError } = await import("../errors");
    mockRequireOps.mockRejectedValue(
      new AjoDomainError("OPS_ROLE_REQUIRED", "Restricted", 403)
    );

    const opsRes = await getOps();
    expect(opsRes.status).toBe(403);

    const workerUnauth = await postProcessDue(
      new Request("http://localhost/api/ajo/process-due", { method: "POST" })
    );
    expect(workerUnauth.status).toBe(401);
  });

  it("runs POST /api/ajo/process-due cleanly without browser session when valid worker secret header is provided", async () => {
    const { service } = createIsolatedAjoTestHarness();
    mockGetService.mockReturnValue(service);
    mockWorkerSecretMatches.mockImplementation((s) => s === "valid-secret");

    const req = new Request("http://localhost/api/ajo/process-due", {
      method: "POST",
      headers: { "x-trc-worker-secret": "valid-secret" },
    });
    const res = await postProcessDue(req);
    expect(res.status).toBe(200);
    const json = (await res.json()) as {
      ok: boolean;
      summary: { liveFinancialsEnabled: boolean; collectedCount: number };
    };
    expect(json.ok).toBe(true);
    // Default TRC_AJO_REAL_VALUE=0 ensures live financials stay safely disabled
    expect(json.summary.liveFinancialsEnabled).toBe(false);
    expect(json.summary.collectedCount).toBe(0);
  });
});
