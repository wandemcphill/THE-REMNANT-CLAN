import { NextResponse } from "next/server";
import { getConnectionsDeps, ensureSeeded } from "@/lib/connections/runtime";
import { handleDiditWebhook } from "@/lib/connections/services/verification";
import { diditConfig } from "@/lib/connections/settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY = 256 * 1024;

/**
 * Didit verification webhook. The RAW body is read exactly once and HMAC-verified before anything is parsed.
 * Idempotent (event ledger), replay-protected (timestamp window) and never trusts a session we did not create.
 */
export async function POST(request: Request) {
  const raw = await request.text();
  if (raw.length > MAX_BODY) return NextResponse.json({ ok: false, error: "too_large" }, { status: 413 });
  const secret = diditConfig().webhookSecret;
  let deps;
  try {
    deps = getConnectionsDeps({ admin: true });
    await ensureSeeded(deps);
  } catch {
    return NextResponse.json({ ok: false, error: "unavailable" }, { status: 503 });
  }
  try {
    const r = await handleDiditWebhook(deps, raw, {
      signatureV2: request.headers.get("x-signature-v2"),
      signature: request.headers.get("x-signature"),
      timestamp: request.headers.get("x-timestamp"),
    }, secret);
    return NextResponse.json(r.body, { status: r.status });
  } catch (e) {
    console.error("[connections:didit]", e instanceof Error ? e.message : e);
    // 500 makes Didit retry; the event ledger makes the retry safe.
    return NextResponse.json({ ok: false, error: "processing_failed" }, { status: 500 });
  }
}
