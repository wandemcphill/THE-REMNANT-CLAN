import { NextRequest, NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { resolveNextRequestArenaAuth } from "@/lib/arena/http-handlers";
import { BoxingDomainError } from "./errors";
import { MemoryBoxingStore } from "./memory-store";
import { BoxingService } from "./service";
import { SupabaseBoxingStore } from "./supabase-store";

declare global {
  var __trcBoxingMemoryService: BoxingService | undefined;
}

export function isBoxingPersistentStore(): boolean {
  return (
    Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL) &&
    Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY) &&
    process.env.TRC_BOXING_STORE !== "memory"
  );
}

export function createSupabaseServiceClient() {
  const client = createServiceRoleClient();
  if (!client) {
    throw new BoxingDomainError("DB_UNAVAILABLE", "Supabase service role client is not configured.", 503);
  }
  return client;
}

export function getBoxingService(): BoxingService {
  if (isBoxingPersistentStore()) {
    return new BoxingService(new SupabaseBoxingStore(createSupabaseServiceClient()));
  }

  if (!globalThis.__trcBoxingMemoryService) {
    globalThis.__trcBoxingMemoryService = new BoxingService(new MemoryBoxingStore());
  }
  return globalThis.__trcBoxingMemoryService;
}

export async function getMemberSpendableTrcBalance(userId: string): Promise<number> {
  if (!isBoxingPersistentStore()) {
    const svc = getBoxingService();
    if (svc.store instanceof MemoryBoxingStore) {
      return svc.store.getTestWalletBalance(userId);
    }
    return 0;
  }
  try {
    const svcClient = createSupabaseServiceClient();
    const { data: account } = await svcClient
      .from("trc_coin_accounts")
      .select("id")
      .eq("code", `user:${userId}:trc_coin`)
      .eq("asset_unit", "trc_coin")
      .maybeSingle();
    if (!account) return 0;
    const { data: proj } = await svcClient
      .from("trc_coin_balance_projections")
      .select("balance")
      .eq("account_id", account.id)
      .maybeSingle();
    return Number(proj?.balance ?? 0);
  } catch {
    return 0;
  }
}

export async function readJsonBody(request: NextRequest, maxBytes = 24_576): Promise<Record<string, unknown>> {
  const raw = await request.text();
  if (raw.length > maxBytes) {
    throw new BoxingDomainError("PAYLOAD_TOO_LARGE", "Request body exceeds maximum size.", 413);
  }
  if (!raw.trim()) return {};
  const parsed = JSON.parse(raw) as unknown;
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new BoxingDomainError("INVALID_JSON", "JSON object body expected.", 400);
  }
  return parsed as Record<string, unknown>;
}

export function handleBoxingError(err: unknown): NextResponse {
  if (err instanceof BoxingDomainError) {
    return NextResponse.json(
      { ok: false, error: err.message, code: err.code },
      { status: err.status },
    );
  }
  if (err instanceof SyntaxError) {
    return NextResponse.json({ ok: false, error: "Malformed JSON body.", code: "INVALID_JSON" }, { status: 400 });
  }
  const msg = err instanceof Error ? err.message : "Unexpected boxing service error.";
  return NextResponse.json({ ok: false, error: msg, code: "INTERNAL_ERROR" }, { status: 500 });
}

export async function withAuthenticatedMember(
  request: NextRequest,
  handler: (ctx: { userId: string; isStaff: boolean; service: BoxingService }) => Promise<NextResponse>,
): Promise<NextResponse> {
  try {
    const auth = await resolveNextRequestArenaAuth();
    if (!auth.userId) {
      return NextResponse.json(
        { ok: false, error: "TRC member sign-in required.", code: "UNAUTHENTICATED" },
        { status: 401 },
      );
    }
    const service = getBoxingService();
    return await handler({ userId: auth.userId, isStaff: auth.isStaff, service });
  } catch (err) {
    return handleBoxingError(err);
  }
}
