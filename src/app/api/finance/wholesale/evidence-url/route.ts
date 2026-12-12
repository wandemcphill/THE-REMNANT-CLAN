import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import {
  canViewTreasuryPage,
  isPlatformOwnerRole,
  type TreasuryPermissionFlags,
} from "@/lib/finance/permissions";
import type { Profile } from "@/types/database";

export const runtime = "nodejs";

const BUCKET = "trc-trader-kyc";
const TTL_SECONDS = 120;
const SAFE_PATH =
  /^(?:wholesale|trader)\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\//i;

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as {
    orderId?: string;
  } | null;
  if (!body?.orderId) {
    return NextResponse.json({ error: "orderId required" }, { status: 400 });
  }

  const service = createServiceRoleClient();
  if (!service) {
    return NextResponse.json(
      { error: "Service role unavailable" },
      { status: 500 }
    );
  }

  const [{ data: me }, { data: perm }, { data: order }] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    supabase
      .from("trc_coin_treasury_permissions")
      .select(
        "can_transfer, can_view_treasury, can_view_history, expires_at, active"
      )
      .eq("grantee_user_id", user.id)
      .maybeSingle(),
    service
      .from("trc_coin_purchase_orders")
      .select("id, trader_user_id, evidence_path")
      .eq("id", body.orderId)
      .maybeSingle(),
  ]);

  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const role = (me as Profile | null)?.role ?? null;
  const isOwner = isPlatformOwnerRole(role);
  const permFlags: TreasuryPermissionFlags | null = perm
    ? {
        can_transfer: Boolean(perm.can_transfer),
        can_view_treasury: Boolean(perm.can_view_treasury),
        can_view_history: Boolean(perm.can_view_history),
        max_transaction_amount: null,
        daily_transfer_limit: null,
        approval_threshold: null,
        expires_at: (perm.expires_at as string | null) ?? null,
        active: Boolean(perm.active),
      }
    : null;

  const isOwningTrader = order.trader_user_id === user.id;
  const canTreasuryView = canViewTreasuryPage(isOwner, permFlags);

  if (!isOwningTrader && !canTreasuryView) {
    return NextResponse.json(
      { error: "Access restricted to owning trader or authorized treasury staff" },
      { status: 403 }
    );
  }

  const path = order.evidence_path;
  if (
    typeof path !== "string" ||
    path.includes("..") ||
    /^https?:\/\//i.test(path) ||
    !SAFE_PATH.test(path)
  ) {
    return NextResponse.json(
      { error: "No private uploaded receipt path is attached to this order" },
      { status: 400 }
    );
  }

  const { error: auditErr } = await service
    .from("trc_coin_audit_events")
    .insert({
      event_type: "wholesale_evidence_viewed",
      actor_user_id: user.id,
      entity_type: "trc_coin_purchase_orders",
      entity_id: order.id,
      detail: { ttl_seconds: TTL_SECONDS },
    });
  if (auditErr) {
    return NextResponse.json(
      { error: "Could not record evidence access audit" },
      { status: 500 }
    );
  }

  const { data: signed, error: signErr } = await service.storage
    .from(BUCKET)
    .createSignedUrl(path, TTL_SECONDS);
  if (signErr || !signed?.signedUrl) {
    return NextResponse.json(
      { error: signErr?.message || "Could not create signed URL" },
      { status: 400 }
    );
  }

  return NextResponse.json({
    url: signed.signedUrl,
    expiresInSeconds: TTL_SECONDS,
  });
}
