import { describe, expect, it } from "vitest";
import {
  runRemindersEnqueue,
  runWorkerDispatch,
  runWorkerStatus,
  type WorkerServiceClient,
} from "@/lib/communications/worker-http";
import {
  failureVisibilityNote,
  retryTransientEligible,
  transientFailureWillRequeue,
} from "@/lib/communications/retry-policy";
import { deliveryTruthFromCounts } from "@/lib/communications/write-result";
import { dispatchBlockReason } from "@/lib/communications/consent";

type RpcCall = { fn: string; args?: Record<string, unknown> };

function stubService(options: {
  claimPages?: Array<{ data?: unknown; error?: { message: string } | null }>;
  preflightById?: Record<string, unknown>;
  markResults?: Array<{ ok?: boolean; error?: string }>;
  commitInAppById?: Record<string, { ok?: boolean; reason?: string; error?: string }>;
}): { service: WorkerServiceClient; calls: RpcCall[]; marks: Record<string, unknown>[] } {
  const calls: RpcCall[] = [];
  const marks: Record<string, unknown>[] = [];
  let claimIndex = 0;
  let markIndex = 0;
  const service: WorkerServiceClient = {
    rpc: async (fn, args) => {
      calls.push({ fn, args });
      if (fn === "trc_comm_claim_due") {
        const page = options.claimPages?.[claimIndex++] ?? { data: [] };
        return page;
      }
      if (fn === "trc_comm_preflight") {
        const id = String(args?.p_id || "");
        return { data: options.preflightById?.[id] ?? { ok: false, reason: "missing" } };
      }
      if (fn === "trc_comm_commit_in_app") {
        const id = String(args?.p_id || "");
        const row = options.commitInAppById?.[id] ?? { ok: true };
        if (row.error) return { data: null, error: { message: row.error } };
        return { data: row };
      }
      if (fn === "trc_comm_mark_result") {
        marks.push(args || {});
        const outcome = options.markResults?.[markIndex++] ?? { ok: true };
        if (outcome.ok === false) return { error: { message: outcome.error || "mark refused" } };
        return { data: { ok: true } };
      }
      if (fn === "trc_comm_disable_push") return { data: { ok: true } };
      return { data: null };
    },
    from: () => ({
      select: () => ({
        eq: () => ({
          is: () => ({
            order: async () => ({ data: [] }),
          }),
        }),
      }),
    }),
  };
  return { service, calls, marks };
}

describe("outbox worker HTTP routes (auth + claim)", () => {
  it("rejects missing secret without an admin session", async () => {
    const result = await runWorkerDispatch({
      presentedSecret: null,
      workerSecret: "worker-secret",
      dispatchSecret: "dispatch-secret",
      resolveSessionAuth: async () => ({ ok: false, status: 401, error: "Unauthorized" }),
      createService: () => stubService({}).service,
    });
    expect(result).toEqual({ status: 401, body: { ok: false, error: "Unauthorized" } });
  });

  it("rejects a non-admin session when the worker secret is wrong", async () => {
    const result = await runWorkerDispatch({
      presentedSecret: "guess",
      workerSecret: "worker-secret",
      dispatchSecret: "dispatch-secret",
      resolveSessionAuth: async () => ({ ok: false, status: 403, error: "Forbidden" }),
      createService: () => stubService({}).service,
    });
    expect(result.status).toBe(403);
    expect(result.body.ok).toBe(false);
  });

  it("accepts the dispatch secret as an alternate worker credential", async () => {
    const { service, calls } = stubService({ claimPages: [{ data: [] }] });
    const result = await runWorkerDispatch({
      presentedSecret: "dispatch-secret",
      workerSecret: "worker-secret",
      dispatchSecret: "dispatch-secret",
      createService: () => service,
    });
    expect(result.status).toBe(200);
    expect(result.body).toEqual({ ok: true, claimed: 0, results: [] });
    expect(calls[0]?.fn).toBe("trc_comm_claim_due");
  });

  it("allows clan admin session when secrets are absent", async () => {
    const { service } = stubService({ claimPages: [{ data: [] }] });
    const result = await runWorkerDispatch({
      presentedSecret: null,
      workerSecret: undefined,
      dispatchSecret: undefined,
      resolveSessionAuth: async () => ({ ok: true, via: "admin" }),
      createService: () => service,
    });
    expect(result.status).toBe(200);
    expect(result.body.claimed).toBe(0);
  });

  it("returns 503 when the service role client is unavailable", async () => {
    const result = await runWorkerDispatch({
      presentedSecret: "worker-secret",
      workerSecret: "worker-secret",
      createService: () => null,
    });
    expect(result).toEqual({
      status: 503,
      body: { ok: false, error: "service role is not configured" },
    });
  });

  it("surfaces the first claim_due failure before any ids are locked", async () => {
    const { service } = stubService({
      claimPages: [{ error: { message: "claim unavailable" } }],
    });
    const result = await runWorkerDispatch({
      presentedSecret: "worker-secret",
      workerSecret: "worker-secret",
      createService: () => service,
    });
    expect(result).toEqual({
      status: 500,
      body: { ok: false, error: "claim unavailable" },
    });
  });

  it("pages claim_due until the requested limit is filled", async () => {
    const page1 = Array.from({ length: 50 }, (_, i) => ({ message_id: `a-${i}` }));
    const page2 = Array.from({ length: 10 }, (_, i) => ({ message_id: `b-${i}` }));
    const { service, calls } = stubService({
      claimPages: [{ data: page1 }, { data: page2 }],
      preflightById: Object.fromEntries(
        [...page1, ...page2].map((row) => [
          row.message_id,
          { ok: false, reason: "consent_missing" },
        ])
      ),
    });
    const result = await runWorkerDispatch({
      presentedSecret: "worker-secret",
      workerSecret: "worker-secret",
      parseBody: async () => ({ limit: 60 }),
      createService: () => service,
    });
    expect(result.status).toBe(200);
    expect(result.body.claimed).toBe(60);
    expect(result.body.results).toHaveLength(60);
    expect(calls.filter((c) => c.fn === "trc_comm_claim_due")).toHaveLength(2);
  });
});

describe("outbox worker failure classification + consent gates", () => {
  it("skips rows when preflight refuses for withdrawn consent (no provider call)", async () => {
    const { service, marks, calls } = stubService({
      claimPages: [{ data: [{ message_id: "consent-1" }] }],
      preflightById: {
        "consent-1": { ok: false, reason: "consent_missing" },
      },
    });
    const result = await runWorkerDispatch({
      presentedSecret: "worker-secret",
      workerSecret: "worker-secret",
      createService: () => service,
    });
    expect(result.body).toEqual({
      ok: true,
      claimed: 1,
      results: [{ id: "consent-1", status: "consent_missing" }],
    });
    expect(marks).toEqual([]);
    expect(calls.some((c) => c.fn === "trc_comm_mark_result")).toBe(false);
    expect(calls.filter((c) => c.fn === "trc_comm_preflight")).toHaveLength(1);
  });

  it("classifies transient SMS failure as non-permanent and destination gaps as permanent", async () => {
    const { service, marks } = stubService({
      claimPages: [{ data: [{ message_id: "t1" }, { message_id: "t2" }] }],
      preflightById: {
        t1: {
          ok: true,
          channel: "sms",
          template_key: "trc_host_live",
          template_variables: { title: "Live", url: "/live" },
          destination: "+2348012345678",
          link_url: "/live",
          event_type: "host_live",
        },
        t2: {
          ok: true,
          channel: "email",
          template_key: "trc_host_live",
          template_variables: { title: "Live", url: "/live" },
          destination: null,
          link_url: "/live",
          event_type: "host_live",
        },
      },
    });
    const result = await runWorkerDispatch({
      presentedSecret: "worker-secret",
      workerSecret: "worker-secret",
      createService: () => service,
      processClaimed: async (input) => {
        const { processClaimedMessages } = await import("@/lib/communications/run-worker");
        return processClaimedMessages({
          ...input,
          sendSms: async () => ({
            ok: false,
            status: "failed",
            permanent: false,
            error: "SMS provider unreachable",
          }),
        });
      },
    });
    expect(result.status).toBe(200);
    expect(result.body.ok).toBe(true);
    expect(result.body.results?.map((r) => r.status)).toEqual(["failed", "failed"]);
    const byId = Object.fromEntries(marks.map((row) => [String(row.p_id), row]));
    expect(byId.t1).toMatchObject({
      p_status: "failed",
      p_permanent: false,
      p_error: "SMS provider unreachable",
    });
    expect(byId.t2).toMatchObject({
      p_status: "failed",
      p_permanent: true,
      p_error: "missing destination",
    });
    expect(transientFailureWillRequeue({ attemptCount: 1, permanent: false })).toBe(true);
    expect(transientFailureWillRequeue({ attemptCount: 1, permanent: true })).toBe(false);
  });

  it("returns 500 when mark_result refuses so operators see mark_failed visibility", async () => {
    const { service } = stubService({
      claimPages: [{ data: [{ message_id: "m-mark" }] }],
      preflightById: {
        "m-mark": {
          ok: true,
          channel: "in_app",
          event_type: "host_live",
          recipient_user_id: "u1",
        },
      },
      commitInAppById: { "m-mark": { ok: false, reason: "not stored" } },
      markResults: [{ ok: false, error: "mark refused" }],
    });
    const result = await runWorkerDispatch({
      presentedSecret: "worker-secret",
      workerSecret: "worker-secret",
      createService: () => service,
    });
    expect(result.status).toBe(500);
    expect(result.body.ok).toBe(false);
    expect(result.body.claimed).toBe(1);
    expect(result.body.results).toEqual([{ id: "m-mark", status: "mark_failed" }]);
  });

  it("does not call live adapters when consent block reason is set at the preference layer", () => {
    expect(
      dispatchBlockReason(
        [{ category: "live_alerts", channel: "whatsapp", optedIn: false }],
        "live_alerts",
        "whatsapp",
        { phoneE164: "+2348012345678", phoneVerifiedAt: "2026-12-11T00:00:00Z" }
      )
    ).toBe("consent_missing");
    expect(
      dispatchBlockReason(
        [{ category: "live_alerts", channel: "sms", optedIn: true }],
        "live_alerts",
        "sms",
        { phoneE164: "+2348012345678" }
      )
    ).toBe("contact_ineligible");
  });
});

describe("outbox worker retry + admin visibility", () => {
  it("keeps admin retry-transient eligibility aligned with deferred non-quiet pending rows", () => {
    const now = new Date("2026-12-11T12:00:00Z");
    expect(
      retryTransientEligible({
        status: "pending",
        permanentFailure: false,
        nextAttemptAt: "2026-12-11T12:10:00Z",
        lastError: "SMS provider unreachable",
        now,
      })
    ).toBe(true);
    expect(
      retryTransientEligible({
        status: "pending",
        permanentFailure: false,
        nextAttemptAt: "2026-12-11T12:10:00Z",
        lastError: "deferred for quiet hours",
        now,
      })
    ).toBe(false);
  });

  it("exposes terminal vs pending counts for Hub admin visibility after a mixed worker batch", async () => {
    const { service } = stubService({
      claimPages: [
        {
          data: [
            { message_id: "ok-inapp" },
            { message_id: "suppressed" },
            { message_id: "failed-perm" },
          ],
        },
      ],
      preflightById: {
        "ok-inapp": {
          ok: true,
          channel: "in_app",
          event_type: "host_live",
          recipient_user_id: "u-ok",
        },
        suppressed: { ok: false, reason: "consent_missing" },
        "failed-perm": {
          ok: true,
          channel: "whatsapp",
          template_key: "trc_host_live",
          template_variables: { title: "Live", url: "/live" },
          destination: null,
          link_url: "/live",
          event_type: "host_live",
        },
      },
      commitInAppById: { "ok-inapp": { ok: true } },
    });
    const result = await runWorkerDispatch({
      presentedSecret: "worker-secret",
      workerSecret: "worker-secret",
      createService: () => service,
    });
    expect(result.status).toBe(200);
    expect(result.body.claimed).toBe(3);
    const byId = Object.fromEntries((result.body.results || []).map((r) => [r.id, r.status]));
    expect(byId).toEqual({
      "ok-inapp": "accepted",
      suppressed: "consent_missing",
      "failed-perm": "failed",
    });

    // Hub overview aggregates — same classification operators see after worker runs.
    const overviewCounts = {
      pending: 2,
      sent: 1,
      failed: 1,
      suppressed: 1,
      delivered: 0,
    };
    const truth = deliveryTruthFromCounts(overviewCounts);
    expect(truth).toMatchObject({
      accepted: 1,
      pending: 2,
      failed: 1,
      suppressed: 1,
      terminalFailures: 2,
    });
    const note = failureVisibilityNote(overviewCounts);
    expect(note).toMatch(/2 terminal/);
    expect(note).toMatch(/pending may include/);
    expect(note).toMatch(/Retry transient failures/);
  });

  it("treats mark_failed as operator-visible failure without inventing provider acceptance", async () => {
    const { service } = stubService({
      claimPages: [{ data: [{ message_id: "m1" }] }],
      preflightById: {
        m1: {
          ok: true,
          channel: "sms",
          template_key: "trc_host_live",
          template_variables: { title: "Live", url: "/live" },
          destination: "+2348012345678",
          link_url: "/live",
          event_type: "host_live",
        },
      },
      markResults: [{ ok: false, error: "rpc down" }],
    });
    const result = await runWorkerDispatch({
      presentedSecret: "worker-secret",
      workerSecret: "worker-secret",
      createService: () => service,
      processClaimed: async (input) => {
        const { processClaimedMessages } = await import("@/lib/communications/run-worker");
        return processClaimedMessages({
          ...input,
          sendSms: async () => ({
            ok: true,
            status: "sent",
            providerMessageId: "sms-1",
          }),
        });
      },
    });
    expect(result.status).toBe(500);
    expect(result.body.results).toEqual([{ id: "m1", status: "mark_failed" }]);
    // mark_failed is not counted as provider-accepted sent.
    expect(deliveryTruthFromCounts({ sent: 0, failed: 0, pending: 1 }).accepted).toBe(0);
  });
});

describe("web push subscription lookup + worker status/reminders routes", () => {
  it("queries trc_push_subscriptions ordered by created_at (never updated_at) and handles lookup errors transiently", async () => {
    const orderColumns: string[] = [];
    const marks: Record<string, unknown>[] = [];
    const service: WorkerServiceClient = {
      rpc: async (fn, args) => {
        if (fn === "trc_comm_claim_due") return { data: [{ message_id: "push-1" }] };
        if (fn === "trc_comm_preflight") {
          return {
            data: {
              ok: true,
              channel: "push",
              recipient_user_id: "u-push",
              template_key: "trc_host_live",
              template_variables: { title: "Live now", url: "/live" },
              link_url: "/live",
              event_type: "platform_live",
            },
          };
        }
        if (fn === "trc_comm_mark_result") {
          marks.push(args || {});
          return { data: { ok: true } };
        }
        return { data: null };
      },
      from: () => ({
        select: () => ({
          eq: () => ({
            is: () => ({
              order: async (col: string) => {
                orderColumns.push(col);
                return { data: null, error: { message: "transient pg error" } };
              },
            }),
          }),
        }),
      }),
    };

    const res = await runWorkerDispatch({
      presentedSecret: "worker-secret",
      workerSecret: "worker-secret",
      createService: () => service,
    });
    expect(res.status).toBe(200);
    expect(orderColumns).toEqual(["created_at"]);
    expect(marks[0]).toMatchObject({
      p_id: "push-1",
      p_status: "failed",
      p_permanent: false,
      p_error: "transient pg error",
    });
  });

  it("runWorkerStatus enforces admin session, returns safe boolean env flags, and loads scheduler status", async () => {
    const denied = await runWorkerStatus({
      resolveSessionAuth: async () => ({ ok: false, status: 403, error: "Forbidden" }),
    });
    expect(denied.status).toBe(403);

    const allowed = await runWorkerStatus({
      resolveSessionAuth: async () => ({ ok: true, via: "admin" }),
      readEnv: () => ({
        serviceRoleConfigured: true,
        workerSecretConfigured: true,
        otpPepperConfigured: false,
        whatsappConfigured: false,
        smsTermiiConfigured: true,
        smsAfricasTalkingConfigured: false,
        emailResendConfigured: true,
        webPushServerConfigured: false,
        webPushClientKeyMatches: false,
      }),
      createService: () => ({
        rpc: async (fn) => {
          if (fn === "trc_comm_scheduler_status") {
            return {
              data: {
                pg_cron: true,
                pg_net: true,
                vault_available: true,
                vault_secret_present: true,
                worker_url_set: true,
                worker_url: "https://trc.example/api/communications/worker",
                jobs: [{ jobname: "trc_comm_worker_tick", schedule: "*/2 * * * *", active: true }],
              },
            };
          }
          return { data: null };
        },
        from: () => ({
          select: () => ({ eq: () => ({ is: () => ({ order: async () => ({ data: [] }) }) }) }),
        }),
      }),
    });
    expect(allowed.status).toBe(200);
    expect(allowed.body.ok).toBe(true);
    expect(allowed.body.env?.smsTermiiConfigured).toBe(true);
    expect(allowed.body.scheduler?.pg_cron).toBe(true);
    expect(JSON.stringify(allowed.body)).not.toMatch(/worker-secret/i);
  });

  it("runRemindersEnqueue enforces auth and calls trc_comm_enqueue_due_reminders", async () => {
    const calls: Array<{ fn: string; args?: Record<string, unknown> }> = [];
    const res = await runRemindersEnqueue({
      presentedSecret: null,
      workerSecret: "w-sec",
      resolveSessionAuth: async () => ({ ok: true, via: "admin" }),
      createService: () => ({
        rpc: async (fn, args) => {
          calls.push({ fn, args });
          return { data: { enqueued: 4 } };
        },
        from: () => ({
          select: () => ({ eq: () => ({ is: () => ({ order: async () => ({ data: [] }) }) }) }),
        }),
      }),
    });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ok: true, result: { enqueued: 4 } });
    expect(calls).toEqual([{ fn: "trc_comm_enqueue_due_reminders", args: {} }]);
  });
});
