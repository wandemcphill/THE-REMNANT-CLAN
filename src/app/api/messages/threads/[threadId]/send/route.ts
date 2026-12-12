import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { resolvePublicMediaUrl } from "@/lib/public-profile";

function isSafeAttachmentUrl(raw: unknown): raw is string {
  if (typeof raw !== "string") return false;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.startsWith("blob:") || trimmed.startsWith("data:")) {
    return false;
  }
  return trimmed.startsWith("https://") || trimmed.startsWith("/api/media/");
}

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

  const rawAttachments: unknown[] = Array.isArray(body?.attachmentUrls)
    ? body.attachmentUrls
    : isSafeAttachmentUrl(body?.attachmentUrl)
      ? [body.attachmentUrl]
      : [];
  const attachmentUrls = rawAttachments
    .filter(isSafeAttachmentUrl)
    .map((u) => resolvePublicMediaUrl(u) ?? u)
    .slice(0, 6);

  const rawReply =
    body?.replyTo && typeof body.replyTo === "object"
      ? (body.replyTo as Record<string, unknown>)
      : null;
  const replyTo =
    rawReply &&
    typeof rawReply.id === "string" &&
    typeof rawReply.senderName === "string" &&
    typeof rawReply.preview === "string"
      ? {
          id: rawReply.id.slice(0, 64),
          senderName: rawReply.senderName.trim().slice(0, 48),
          preview: rawReply.preview.trim().slice(0, 140),
        }
      : null;

  const messageKind = stickerId ? "sticker" : "text";

  if (!stickerId && attachmentUrls.length === 0 && (text.length < 1 || text.length > 2000)) {
    return NextResponse.json(
      { error: "Message text must be between 1 and 2000 characters" },
      { status: 400 },
    );
  }
  if (text.length > 2000) {
    return NextResponse.json(
      { error: "Message text must be 2000 characters or fewer" },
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
  } else {
    if (attachmentUrls.length > 0) {
      metadata.attachment_urls = attachmentUrls;
      metadata.attachment_type = "image";
      if (!resolvedBody) {
        resolvedBody = attachmentUrls.length > 1 ? `Shared ${attachmentUrls.length} pictures` : "Shared a picture";
      }
    }
    if (replyTo) {
      metadata.reply_to = replyTo;
    }
  }

  // Primary insert including 20261298 extended columns
  let { data: inserted, error: insErr } = await supabase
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

  // Graceful fallback if live DB has not yet applied 20261298 extended dm_messages columns
  if (
    insErr &&
    !stickerId &&
    (insErr.code === "42703" ||
      insErr.code === "PGRST204" ||
      /column .* does not exist|could not find/i.test(insErr.message))
  ) {
    const encodedLines: string[] = [];
    if (replyTo) {
      encodedLines.push(`[trc-reply:${replyTo.senderName}] ${replyTo.preview}`);
    }
    for (const url of attachmentUrls) {
      encodedLines.push(`[trc-img:${url}]`);
    }
    if (text) encodedLines.push(text);
    const fallbackBody = encodedLines.join("\n").slice(0, 2000);

    const retry = await supabase
      .from("dm_messages")
      .insert({
        thread_id: threadId,
        sender_id: user.id,
        body: fallbackBody || resolvedBody,
      })
      .select("*")
      .single();
    inserted = retry.data;
    insErr = retry.error;
  }

  if (insErr) {
    return NextResponse.json({ error: insErr.message }, { status: 403 });
  }

  return NextResponse.json({ ok: true, message: inserted });
}
