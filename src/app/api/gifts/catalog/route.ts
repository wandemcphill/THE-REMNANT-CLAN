import { NextResponse } from "next/server";
import { isGiftAvailableIn } from "@/lib/gifts/gift-catalog-admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Active gift catalogue with live prices. Prices always come from here (the database), never from
 * client constants. Pass `?context=dm|live|chase|...` to receive only gifts offered in that context.
 */
export async function GET(request: Request) {
  const supabase = await createClient();
  let { data, error } = await supabase
    .from("trc_simple_gift_catalog")
    .select("id, slug, title, description, asset_url, price_trc, sort_order, tier, animation_key, category, availability")
    .eq("is_active", true)
    .order("sort_order", { ascending: true });

  if (error && /column|does not exist/i.test(error.message)) {
    // Deployed ahead of 20261332_trc_gift_engine_catalogue.sql: serve the legacy shape.
    const legacy = await supabase
      .from("trc_simple_gift_catalog")
      .select("id, slug, title, description, asset_url, price_trc, sort_order")
      .eq("is_active", true)
      .order("sort_order", { ascending: true });
    data = legacy.data as typeof data;
    error = legacy.error;
  }

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  const context = new URL(request.url).searchParams.get("context");
  const items = (data ?? []).filter((item) =>
    context ? isGiftAvailableIn((item as { availability?: string }).availability, context) : true,
  );
  return NextResponse.json({ items });
}
