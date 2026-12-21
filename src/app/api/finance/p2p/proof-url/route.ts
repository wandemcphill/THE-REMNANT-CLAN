import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";
import type { Profile } from "@/types/database";

export const runtime = "nodejs";

const BUCKET = "trc-trader-kyc";
const TTL_SECONDS = 120;
const SAFE_P2P_PATH =
  /^p2p\/([0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12})\/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\/(?:fiat|coin|dispute)-[0-9a-f-]+\.(?:webp|pdf)$/i;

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
    path?: string;
  } | null;

  const orderId = (body?.orderId || "").trim();
  const path = (body?.path || "").trim();

  if (!orderId || !path) {
    return NextResponse.json(
      { error: "orderId and path are required" },
      { status: 400 }
    );
  }

  const pathMatch = SAFE_P2P_PATH.exec(path);
  if (
    !pathMatch ||
    path.includes("..") ||
    /^https?:\/\//i.test(path) ||
    pathMatch[1].toLowerCase() !== orderId.toLowerCase()
  ) {
    return NextResponse.json({ error: "Invalid P2P proof path" }, { status: 400 });
  }

  const service = createServiceRoleClient();
  if (!service) {
    return NextResponse.json({ error: "Service role unavailable" }, { status: 500 });
  }

  const [{ data: me }, { data: order }] = await Promise.all([
    supabase.from("profiles").select("role").eq("id", user.id).maybeSingle(),
    service
      .from("trc_p2p_orders")
      .select("id, customer_user_id, trader_user_id")
      .eq("id", orderId)
      .maybeSingle(),
  ]);

  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const isParty =
    order.customer_user_id === user.id || order.trader_user_id === user.id;
  const isOwner = isPlatformOwnerRole((me as Profile | null)?.role ?? null);
  if (!isParty && !isOwner) {
    return NextResponse.json(
      { error: "Restricted to order participants or platform owner" },
      { status: 403 }
    );
  }

  const { data: signed, error: signErr } = await service.storage
    .from(BUCKET)
    .createSignedUrl(path, TTL_SECONDS);

  if (signErr || !signed?.signedUrl) {
    return NextResponse.json(
      { error: signErr?.message || "Could not sign proof URL" },
      { status: 400 }
    );
  }

  return NextResponse.json({ url: signed.signedUrl, expiresInSeconds: TTL_SECONDS });
}
