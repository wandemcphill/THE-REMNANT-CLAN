import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { isClanAdmin } from "@/lib/clan-config";
import type { Profile } from "@/types/database";
import { processClaimedMessages } from "@/lib/communications/run-worker";
import type { PushSubscriptionRecord } from "@/lib/communications/push";

function secretMatches(presented: string | null, expected: string | undefined): boolean {
  if (!presented || !expected) return false;
  const left = Buffer.from(presented);
  const right = Buffer.from(expected);
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

export async function handleWorkerPost(req: NextRequest) {
  const presented = req.headers.get("x-trc-comm-secret");
  const secretOk =
    secretMatches(presented, process.env.TRC_COMM_WORKER_SECRET) ||
    secretMatches(presented, process.env.TRC_COMM_DISPATCH_SECRET);
  if (!secretOk) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
    const { data: me } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
    if (!me || !isClanAdmin((me as Profile).role)) {
      return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
    }
  }

  const service = createServiceRoleClient();
  if (!service) {
    return NextResponse.json({ ok: false, error: "service role is not configured" }, { status: 503 });
  }
  const body = await req.json().catch(() => ({}));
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
        return NextResponse.json({ ok: false, error: error.message }, { status: 500 });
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

  const results = await processClaimedMessages({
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
      const { data: subs } = await service
        .from("trc_push_subscriptions")
        .select("endpoint, p256dh, auth")
        .eq("user_id", userId)
        .is("disabled_at", null)
        .order("updated_at", { ascending: false });
      const valid = (subs || []).filter(
        (sub): sub is PushSubscriptionRecord =>
          Boolean(sub?.endpoint && sub.p256dh && sub.auth)
      );
      return valid.length > 0 ? valid : null;
    },
    disablePush: async (endpoint) => {
      await service.rpc("trc_comm_disable_push", { p_endpoint: endpoint });
    },
  });

  const markFailed = results.some((row) => row.status === "mark_failed");
  return NextResponse.json(
    { ok: !markFailed, claimed: ids.length, results },
    { status: markFailed ? 500 : 200 }
  );
}
