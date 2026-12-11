import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export async function POST(
  request: Request,
  ctx: { params: Promise<{ threadId: string }> },
) {
  const { threadId } = await ctx.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  }

  const body = await request.json().catch(() => null);
  const text = typeof body?.body === "string" ? body.body.trim() : "";
  const stickerId =
    typeof body?.stickerId === "string" ? body.stickerId.trim() : null;
  const messageKind = stickerId
    ? "sticker"
    : typeof body?.messageKind === "string"
      ? body.messageKind.trim()
      : "text";

  if (!stickerId && (text.length < 1 || text.length > 2000)) {
    return NextResponse.json(
      { error: "Message text must be between 1 and 2000 characters" },
      { status: 400 },
    );
  }

  let resolvedBody = text;
  const metadata: Record<string, unknown> = {};

  if (stickerId) {
    const { data: stk, error: stkErr } = await supabase
      .from("trc_stickers")
      .select("id, phrase, asset_url, pack_id, approval_status")
      .eq("id", stickerId)
      .eq("approval_status", "approved")
      .maybeSingle();

    if (stkErr || !stk) {
      return NextResponse.json({ error: "Sticker not found" }, { status: 404 });
    }

    const { data: pack } = await supabase
      .from("trc_sticker_packs")
      .select("id, is_free, price_trc")
      .eq("id", stk.pack_id)
      .maybeSingle();

    const isFree = Boolean(pack?.is_free || Number(pack?.price_trc ?? 0) === 0);
    if (!isFree) {
      const { data: owned } = await supabase
        .from("trc_user_sticker_packs")
        .select("id")
        .eq("user_id", user.id)
        .eq("pack_id", stk.pack_id)
        .is("revoked_at", null)
        .maybeSingle();
      if (!owned) {
        return NextResponse.json(
          { error: "Own or receive this sticker pack to send it in DMs" },
          { status: 403 },
        );
      }
    }

    resolvedBody = text || stk.phrase;
    metadata.sticker_phrase = stk.phrase;
    metadata.sticker_asset_url = stk.asset_url;
  }

  const { data: inserted, error: insErr } = await supabase
    .from("dm_messages")
    .insert({
      thread_id: threadId,
      sender_id: user.id,
      body: resolvedBody,
      message_kind: messageKind,
      sticker_id: stickerId,
      metadata,
    })
    .select("*")
    .single();

  if (insErr) {
    return NextResponse.json({ error: insErr.message }, { status: 403 });
  }

  return NextResponse.json({ ok: true, message: inserted });
}
