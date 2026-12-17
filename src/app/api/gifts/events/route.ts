import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { authoriseRoomGiftContext } from "@/lib/gifts/gift-context-auth";
import { isSafeGiftContextId, isUuid } from "@/lib/gifts/gift-context";
import { allowGiftEventRead } from "@/lib/gifts/gift-rate-limit";
import {
  clampReplayLimit,
  clampReplayWindow,
  replayRowToPayload,
  type ReplayGiftRow,
  type ReplayItemInfo,
} from "@/lib/gifts/gift-replay";
import { createClient } from "@/lib/supabase/server";

/**
 * Read-only replay of recently delivered gifts for one context. Late joiners and reconnecting
 * clients use it to catch up on the gift events they missed; ordering is oldest-first so the
 * per-context queue plays them in order. It never mutates anything and never exposes wallet data.
 */
export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  if (!allowGiftEventRead(user.id)) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const url = new URL(request.url);
  const contextType = url.searchParams.get("contextType");
  const contextId = url.searchParams.get("contextId");
  if (!contextType || !isSafeGiftContextId(contextId)) {
    return NextResponse.json({ error: "contextType and contextId are required" }, { status: 400 });
  }

  const adminDb = createServiceRoleClient();
  if (!adminDb) return NextResponse.json({ error: "Gift replay unavailable" }, { status: 503 });

  // Per-context authorisation.
  if (contextType === "dm") {
    if (!isUuid(contextId)) return NextResponse.json({ error: "Invalid thread" }, { status: 400 });
    const { data: thread } = await supabase
      .from("dm_threads")
      .select("id")
      .eq("id", contextId)
      .or(`founder_id.eq.${user.id},counterpart_id.eq.${user.id}`)
      .maybeSingle();
    if (!thread) return NextResponse.json({ error: "Not a member of this conversation" }, { status: 403 });
  } else {
    const verdict = await authoriseRoomGiftContext(adminDb, { contextType, contextId });
    if (!verdict.ok) {
      const status = verdict.reason === "lookup_failed" ? 503 : 404;
      return NextResponse.json({ error: "Gift context unavailable", reason: verdict.reason }, { status });
    }
  }

  const since = clampReplayWindow(url.searchParams.get("since"));
  const limit = clampReplayLimit(url.searchParams.get("limit"));

  const { data, error } = await adminDb
    .from("trc_gifts")
    .select(
      "id, sender_user_id, beneficiary_profile_id, gross_amount, public_anonymous, gift_kind, simple_gift_item_id, sticker_pack_id, status, created_at",
    )
    .eq("context_type", contextType)
    .eq("context_id", contextId)
    .eq("status", "delivered")
    .gt("created_at", since)
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) return NextResponse.json({ error: "Gift replay failed" }, { status: 500 });

  const rows = (data ?? []) as unknown as ReplayGiftRow[];
  const profileIds = Array.from(
    new Set(
      rows
        .flatMap((r) => [r.sender_user_id, r.beneficiary_profile_id])
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const itemIds = Array.from(new Set(rows.map((r) => r.simple_gift_item_id).filter((v): v is string => Boolean(v))));
  const packIds = Array.from(new Set(rows.map((r) => r.sticker_pack_id).filter((v): v is string => Boolean(v))));

  const [profiles, items, packs] = await Promise.all([
    profileIds.length
      ? adminDb.from("profiles").select("id, username, display_name").in("id", profileIds)
      : Promise.resolve({ data: [] as unknown[] }),
    itemIds.length
      ? adminDb.from("trc_simple_gift_catalog").select("id, slug, title, asset_url").in("id", itemIds)
      : Promise.resolve({ data: [] as unknown[] }),
    packIds.length
      ? adminDb.from("trc_sticker_packs").select("id, title, cover_asset_url").in("id", packIds)
      : Promise.resolve({ data: [] as unknown[] }),
  ]);

  const names = new Map<string, string>();
  for (const p of (profiles.data ?? []) as Array<{ id: string; username?: string | null; display_name?: string | null }>) {
    names.set(p.id, p.display_name || (p.username ? `@${p.username}` : "Player"));
  }
  const itemInfo = new Map<string, ReplayItemInfo>();
  for (const i of (items.data ?? []) as Array<{ id: string; slug: string; title: string; asset_url: string | null }>) {
    itemInfo.set(i.id, { slug: i.slug, title: i.title, assetUrl: i.asset_url });
  }
  for (const p of (packs.data ?? []) as Array<{ id: string; title: string; cover_asset_url: string | null }>) {
    itemInfo.set(p.id, { title: p.title, assetUrl: p.cover_asset_url });
  }

  const events = rows
    .map((row) =>
      replayRowToPayload(row, names, itemInfo.get(row.simple_gift_item_id ?? row.sticker_pack_id ?? "")),
    )
    .filter((payload): payload is NonNullable<typeof payload> => payload !== null);

  return NextResponse.json({ events, since, serverTime: new Date().toISOString() });
}
