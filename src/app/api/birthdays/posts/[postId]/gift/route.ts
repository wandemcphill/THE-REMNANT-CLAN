import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Celebrant-bound TRC gifting on a published birthday post.
 *
 * Reads the active `trc_gift_programmes` split at transaction time via `trc_send_gift`
 * (never hardcodes split percentages) and ALWAYS binds `beneficiary_profile_id` to
 * `trc_birthday_posts.celebrant_user_id` — NEVER to the post author or moderator
 * unless that person is the tagged celebrant.
 */
export async function POST(
  request: Request,
  context: { params: Promise<{ postId: string }> }
) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { postId } = await context.params;
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return NextResponse.json({ error: "Positive TRC gift amount required" }, { status: 400 });
  }

  const idempotencyKey =
    typeof body.idempotencyKey === "string" && body.idempotencyKey.trim().length >= 8
      ? body.idempotencyKey.trim()
      : null;

  if (!idempotencyKey) {
    return NextResponse.json(
      { error: "A stable idempotencyKey is required. Reuse the same key when retrying this gift." },
      { status: 400 }
    );
  }

  const publicAnonymous = Boolean(body.publicAnonymous);
  const programmeId =
    typeof body.programmeId === "string" && body.programmeId.trim()
      ? body.programmeId.trim()
      : undefined;

  const { data: post, error: postError } = await supabase
    .from("trc_birthday_posts")
    .select("id, celebrant_user_id, created_by_user_id, status")
    .eq("id", postId)
    .maybeSingle();

  if (postError || !post) {
    return NextResponse.json({ error: "Birthday post not found" }, { status: 404 });
  }

  if (post.status !== "PUBLISHED") {
    return NextResponse.json(
      { error: "Birthday post is not published yet" },
      { status: 409 }
    );
  }

  // Strictly bind beneficiary to the tagged celebrant (never the moderator/author).
  const celebrantId = post.celebrant_user_id as string;
  if (celebrantId === user.id) {
    return NextResponse.json(
      { error: "You cannot send a birthday gift to yourself" },
      { status: 400 }
    );
  }

  // Explicitly reject if caller attempted to override beneficiary to someone else (e.g., author/mod)
  if (
    typeof body.beneficiaryProfileId === "string" &&
    body.beneficiaryProfileId.trim() &&
    body.beneficiaryProfileId.trim() !== celebrantId
  ) {
    return NextResponse.json(
      { error: "Birthday gifts must go strictly to the tagged celebrant" },
      { status: 403 }
    );
  }

  const { data: giftResult, error: giftError } = await supabase.rpc("trc_send_gift", {
    p_payload: {
      amount,
      idempotency_key: idempotencyKey,
      public_anonymous: publicAnonymous,
      content_type: "birthday_post",
      content_id: post.id,
      beneficiary_profile_id: celebrantId,
      ...(programmeId ? { programme_id: programmeId } : {}),
    },
  });

  if (giftError) {
    return NextResponse.json({ error: giftError.message }, { status: 400 });
  }

  return NextResponse.json({
    ok: true,
    celebrantUserId: celebrantId,
    gift: giftResult,
  });
}
