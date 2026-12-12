import { NextResponse } from "next/server";
import { requireClanAdminContext } from "@/lib/admin/admin-api-helpers";
import { createServiceRoleClient, isAutomationAuthorized } from "@/lib/automation-auth";

export const runtime = "nodejs";

async function runExpirySweep(request: Request) {
  const secretAuthorized = isAutomationAuthorized(request);
  let svc = secretAuthorized ? createServiceRoleClient() : null;

  if (!secretAuthorized) {
    const adminCtx = await requireClanAdminContext();
    if (!adminCtx.ok) return adminCtx.response;
    svc = adminCtx.svc;
  }

  if (!svc) {
    return NextResponse.json(
      { error: "Service role client is not configured" },
      { status: 503 },
    );
  }

  const { data, error } = await svc.rpc("trc_dm_expire_stale_requests");
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, result: data ?? {} });
}

export async function POST(request: Request) {
  return runExpirySweep(request);
}

export async function GET(request: Request) {
  return runExpirySweep(request);
}
