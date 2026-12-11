import { NextResponse } from "next/server";
import {
  arenaStorageUnavailableResponse,
  getRuntimeArenaService,
} from "@/lib/arena/http-handlers";
import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import { createServiceRoleClient } from "@/lib/automation-auth";
import {
  financeWorkerSecretMatches,
  pickFinanceWorkerSecretHeader,
} from "@/lib/finance/worker-auth";
import { createClient } from "@/lib/supabase/server";
import type { Profile } from "@/types/database";

export const runtime = "nodejs";

/**
 * Sweeps stale Arena matches (completing timed-out quizzes naturally or cancelling
 * stuck open matches so queue holds release and unused prize reserves unwind) and
 * prunes abandoned queue tickets. Authorised for clan admins or TRC_FINANCE_WORKER_SECRET.
 */
export async function POST(request: Request) {
  const headerSecret = pickFinanceWorkerSecretHeader(request.headers);
  let authorised = financeWorkerSecretMatches(headerSecret);

  if (!authorised) {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const { data: me } = user
      ? await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle()
      : { data: null };
    const denied = denyUnlessPrivilege(
      { userId: user?.id ?? null, role: (me as Profile | null)?.role },
      "clan_admin",
      {
        unauth: "Sign in required",
        forbid: "Clan admin or worker secret required",
      }
    );
    if (denied) return denied;
    authorised = true;
  }

  let service;
  try {
    service = getRuntimeArenaService();
  } catch (err) {
    return arenaStorageUnavailableResponse(err);
  }

  let maxLiveMinutes = 30;
  let maxScheduledHours = 24;
  let ticketMaxAgeSeconds = 900;
  let limit = 50;

  const rawBody = await request.text();
  if (rawBody.trim()) {
    let parsed: {
      maxLiveMinutes?: unknown;
      maxScheduledHours?: unknown;
      ticketMaxAgeSeconds?: unknown;
      limit?: unknown;
    };
    try {
      parsed = JSON.parse(rawBody) as typeof parsed;
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    if (parsed.maxLiveMinutes !== undefined) {
      if (
        typeof parsed.maxLiveMinutes !== "number" ||
        !Number.isInteger(parsed.maxLiveMinutes) ||
        parsed.maxLiveMinutes < 1 ||
        parsed.maxLiveMinutes > 1440
      ) {
        return NextResponse.json(
          { error: "maxLiveMinutes must be an integer from 1 to 1440" },
          { status: 400 }
        );
      }
      maxLiveMinutes = parsed.maxLiveMinutes;
    }
    if (parsed.maxScheduledHours !== undefined) {
      if (
        typeof parsed.maxScheduledHours !== "number" ||
        !Number.isInteger(parsed.maxScheduledHours) ||
        parsed.maxScheduledHours < 1 ||
        parsed.maxScheduledHours > 720
      ) {
        return NextResponse.json(
          { error: "maxScheduledHours must be an integer from 1 to 720" },
          { status: 400 }
        );
      }
      maxScheduledHours = parsed.maxScheduledHours;
    }
    if (parsed.ticketMaxAgeSeconds !== undefined) {
      if (
        typeof parsed.ticketMaxAgeSeconds !== "number" ||
        !Number.isInteger(parsed.ticketMaxAgeSeconds) ||
        parsed.ticketMaxAgeSeconds < 60 ||
        parsed.ticketMaxAgeSeconds > 86400
      ) {
        return NextResponse.json(
          { error: "ticketMaxAgeSeconds must be an integer from 60 to 86400" },
          { status: 400 }
        );
      }
      ticketMaxAgeSeconds = parsed.ticketMaxAgeSeconds;
    }
    if (parsed.limit !== undefined) {
      if (
        typeof parsed.limit !== "number" ||
        !Number.isInteger(parsed.limit) ||
        parsed.limit < 1 ||
        parsed.limit > 100
      ) {
        return NextResponse.json(
          { error: "limit must be an integer from 1 to 100" },
          { status: 400 }
        );
      }
      limit = parsed.limit;
    }
  }

  let prunedTickets = 0;
  let ticketPruneWarning: string | null = null;
  const db = createServiceRoleClient();
  if (db) {
    const prune = await db.rpc("trc_arena_prune_stale_queue_tickets", {
      p_max_age_seconds: ticketMaxAgeSeconds,
    });
    if (prune.error) {
      ticketPruneWarning = prune.error.message;
    } else if (typeof prune.data === "number") {
      prunedTickets = prune.data;
    }
  }

  try {
    const matches = await service.sweepStaleMatches({
      maxLiveAgeMs: maxLiveMinutes * 60_000,
      maxScheduledAgeMs: maxScheduledHours * 60 * 60_000,
      limit,
    });
    return NextResponse.json({
      ok: true,
      prunedTickets,
      ticketPruneWarning,
      matches,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Arena sweep failed" },
      { status: 500 }
    );
  }
}
