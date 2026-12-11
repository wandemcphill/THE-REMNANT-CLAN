import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { isClanAdmin } from "@/lib/clan-config";
import type { Profile } from "@/types/database";
import { processClaimedMessages } from "@/lib/communications/run-worker";
import { subscriptionIsComplete, type PushSubscriptionRecord } from "@/lib/communications/push";
import {
  readCommsProviderReadiness,
  type CommsProviderReadiness,
} from "@/lib/communications/readiness";

function secretMatches(presented: string | null, expected: string | undefined): boolean {
  if (!presented || !expected) return false;
  const left = Buffer.from(presented);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

/** Minimal service-role surface the HTTP worker needs (claim → preflight → mark). */
export type WorkerServiceClient = {
  rpc: (
    fn: string,
    args?: Record<string, unknown>
  ) => Promise<{ data?: unknown; error?: { message: string } | null }>;
  from: (table: string) => {
    select: (columns: string) => {
      eq: (
        column: string,
        value: string
      ) => {
        is: (
          column: string,
          value: null
        ) => {
          order: (
            column: string,
            options: { ascending: boolean }
          ) => Promise<{ data?: unknown[] | null; error?: { message: string } | null }>;
        };
      };
    };
  };
};

export type WorkerHttpAuth =
  | { ok: true; via: "secret" | "admin" }
  | { ok: false; status: 401 | 403; error: string };

export type WorkerHttpDeps = {
  presentedSecret?: string | null;
  workerSecret?: string | undefined;
  dispatchSecret?: string | undefined;
  /** When secrets do not match, resolve session admin (or unauthorized/forbidden). */
  resolveSessionAuth?: () => Promise<WorkerHttpAuth>;
  createService?: () => WorkerServiceClient | null;
  processClaimed?: typeof processClaimedMessages;
  parseBody?: () => Promise<{ limit?: unknown }>;
};

export type WorkerHttpResult = {
  status: number;
  body: {
    ok: boolean;
    error?: string;
    claimed?: number;
    results?: { id: string; status: string }[];
  };
};

/**
 * Core outbox worker dispatch used by `/api/communications/worker` and
 * `/api/communications/dispatch`. Injectable for Vitest — never calls live SMS/email/WA.
 */
export async function runWorkerDispatch(deps: WorkerHttpDeps = {}): Promise<WorkerHttpResult> {
  const presented = deps.presentedSecret ?? null;
  const workerSecret = deps.workerSecret ?? process.env.TRC_COMM_WORKER_SECRET;
  const dispatchSecret = deps.dispatchSecret ?? process.env.TRC_COMM_DISPATCH_SECRET;
  const secretOk =
    secretMatches(presented, workerSecret) || secretMatches(presented, dispatchSecret);

  let auth: WorkerHttpAuth;
  if (secretOk) {
    auth = { ok: true, via: "secret" };
  } else if (deps.resolveSessionAuth) {
    auth = await deps.resolveSessionAuth();
  } else {
    auth = await defaultResolveSessionAuth();
  }
  if (!auth.ok) {
    return { status: auth.status, body: { ok: false, error: auth.error } };
  }

  const createService = deps.createService ?? (() => createServiceRoleClient() as WorkerServiceClient | null);
  const service = createService();
  if (!service) {
    return { status: 503, body: { ok: false, error: "service role is not configured" } };
  }

  const body = deps.parseBody ? await deps.parseBody() : {};
  const requested = Math.min(Math.max(Number(body.limit) || 50, 1), 100);
  const ids: string[] = [];
  let remaining = requested;
  while (remaining > 0) {
    const pageLimit = Math.min(remaining, 50);
    const { data, error } = await service.rpc("trc_comm_claim_due", {
      p_limit: pageLimit,
      p_worker: "http",
    });
    if (error) {
      if (ids.length === 0) {
        return { status: 500, body: { ok: false, error: error.message } };
      }
      break;
    }
    const batch = (Array.isArray(data) ? data : [])
      .map((row) => String((row as { message_id?: string }).message_id || ""))
      .filter(Boolean);
    if (batch.length === 0) break;
    ids.push(...batch);
    remaining -= batch.length;
    if (batch.length < pageLimit) break;
  }

  const processClaimed = deps.processClaimed ?? processClaimedMessages;
  const results = await processClaimed({
    ids,
    preflight: async (id) => {
      const { data: row } = await service.rpc("trc_comm_preflight", { p_id: id });
      return (row || { ok: false, reason: "missing" }) as { ok?: boolean; reason?: string };
    },
    commitInApp: async (id) => {
      const { data: row, error: commitError } = await service.rpc("trc_comm_commit_in_app", { p_id: id });
      if (commitError) return { ok: false, reason: commitError.message };
      return (row || { ok: false }) as { ok?: boolean; reason?: string };
    },
    mark: async (args) => {
      const { error } = await service.rpc("trc_comm_mark_result", {
        p_id: args.id,
        p_status: args.status,
        p_provider_message_id: args.providerMessageId || null,
        p_error: args.error || null,
        p_permanent: Boolean(args.permanent),
        p_cost_minor: args.costMinor ?? null,
      });
      if (error) return { ok: false as const, error: error.message };
      return { ok: true as const };
    },
    loadPush: async (userId) => {
      const { data: subs, error: pushErr } = await service
        .from("trc_push_subscriptions")
        .select("endpoint, p256dh, auth")
        .eq("user_id", userId)
        .is("disabled_at", null)
        .order("created_at", { ascending: false });
      if (pushErr) {
        throw new Error(pushErr.message);
      }
      const rows = (subs || []) as Partial<PushSubscriptionRecord>[];
      const valid = rows.filter(subscriptionIsComplete);
      return valid.length > 0 ? valid : null;
    },
    disablePush: async (endpoint) => {
      await service.rpc("trc_comm_disable_push", { p_endpoint: endpoint });
    },
  });

  const markFailed = results.some((row) => row.status === "mark_failed");
  return {
    status: markFailed ? 500 : 200,
    body: { ok: !markFailed, claimed: ids.length, results },
  };
}

async function defaultResolveSessionAuth(): Promise<WorkerHttpAuth> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, status: 401, error: "Unauthorized" };
  const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!me || !isClanAdmin((me as Profile).role)) {
    return { ok: false, status: 403, error: "Forbidden" };
  }
  return { ok: true, via: "admin" };
}

export async function handleWorkerPost(req: NextRequest) {
  const result = await runWorkerDispatch({
    presentedSecret: req.headers.get("x-trc-comm-secret"),
    parseBody: async () => {
      const body = await req.json().catch(() => ({}));
      return (body || {}) as { limit?: unknown };
    },
  });
  return NextResponse.json(result.body, { status: result.status });
}

export type WorkerStatusResult = {
  status: number;
  body: {
    ok: boolean;
    error?: string;
    env?: CommsProviderReadiness;
    scheduler?: Record<string, unknown> | null;
    schedulerError?: string | null;
  };
};

async function authoriseWorkerCaller(deps: {
  presentedSecret?: string | null;
  workerSecret?: string | undefined;
  dispatchSecret?: string | undefined;
  resolveSessionAuth?: () => Promise<WorkerHttpAuth>;
}): Promise<WorkerHttpAuth> {
  const presented = deps.presentedSecret ?? null;
  const workerSecret = deps.workerSecret ?? process.env.TRC_COMM_WORKER_SECRET;
  const dispatchSecret = deps.dispatchSecret ?? process.env.TRC_COMM_DISPATCH_SECRET;
  const secretOk =
    secretMatches(presented, workerSecret) || secretMatches(presented, dispatchSecret);
  if (secretOk) return { ok: true, via: "secret" };
  if (deps.resolveSessionAuth) return deps.resolveSessionAuth();
  return defaultResolveSessionAuth();
}

export async function runWorkerStatus(
  deps: Pick<
    WorkerHttpDeps,
    "presentedSecret" | "workerSecret" | "dispatchSecret" | "resolveSessionAuth" | "createService"
  > & { readEnv?: () => CommsProviderReadiness } = {}
): Promise<WorkerStatusResult> {
  const auth = await authoriseWorkerCaller(deps);
  if (!auth.ok) {
    return { status: auth.status, body: { ok: false, error: auth.error } };
  }

  const env = (deps.readEnv ?? readCommsProviderReadiness)();
  const createService =
    deps.createService ?? (() => createServiceRoleClient() as WorkerServiceClient | null);
  const service = createService();
  if (!service) {
    return {
      status: 200,
      body: {
        ok: true,
        env,
        scheduler: null,
        schedulerError: "service role is not configured",
      },
    };
  }

  const { data, error } = await service.rpc("trc_comm_scheduler_status", {});
  return {
    status: 200,
    body: {
      ok: true,
      env,
      scheduler: error ? null : ((data || null) as Record<string, unknown> | null),
      schedulerError: error ? error.message : null,
    },
  };
}

export async function handleWorkerGet(req: NextRequest) {
  const result = await runWorkerStatus({
    presentedSecret: req.headers.get("x-trc-comm-secret"),
  });
  return NextResponse.json(result.body, { status: result.status });
}

export type RemindersEnqueueResult = {
  status: number;
  body: {
    ok: boolean;
    error?: string;
    result?: Record<string, unknown> | null;
  };
};

export async function runRemindersEnqueue(
  deps: Pick<
    WorkerHttpDeps,
    "presentedSecret" | "workerSecret" | "dispatchSecret" | "resolveSessionAuth" | "createService"
  > = {}
): Promise<RemindersEnqueueResult> {
  const auth = await authoriseWorkerCaller(deps);
  if (!auth.ok) {
    return { status: auth.status, body: { ok: false, error: auth.error } };
  }
  const createService =
    deps.createService ?? (() => createServiceRoleClient() as WorkerServiceClient | null);
  const service = createService();
  if (!service) {
    return { status: 503, body: { ok: false, error: "service role is not configured" } };
  }
  const { data, error } = await service.rpc("trc_comm_enqueue_due_reminders", {});
  if (error) {
    return { status: 500, body: { ok: false, error: error.message } };
  }
  return {
    status: 200,
    body: {
      ok: true,
      result: (data || null) as Record<string, unknown> | null,
    },
  };
}

export async function handleRemindersPost(req: NextRequest) {
  const result = await runRemindersEnqueue({
    presentedSecret: req.headers.get("x-trc-comm-secret"),
  });
  return NextResponse.json(result.body, { status: result.status });
}
