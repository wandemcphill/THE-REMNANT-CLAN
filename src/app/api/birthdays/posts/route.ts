import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { denyUnlessPrivilege } from "@/lib/auth/api-role-gates";
import { isClanStaff } from "@/lib/clan-config";
import {
  lagosMidnightIsoForDate,
  sanitizeBirthdayMediaItems,
} from "@/lib/birthdays";
import type { Profile } from "@/types/database";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { data: me } = await supabase
    .from("profiles")
    .select("role")
    .eq("id", user.id)
    .maybeSingle();

  const staff = isClanStaff((me as Profile | null)?.role);

  let query = supabase
    .from("trc_birthday_posts")
    .select(
      "*, celebrant:profiles!trc_birthday_posts_celebrant_user_id_fkey(id, username, display_name, avatar_url, tiktok_handle), author:profiles!trc_birthday_posts_created_by_user_id_fkey(id, username, display_name, role)"
    )
    .order("celebration_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(50);

  if (!staff) {
    query = query.eq("status", "PUBLISHED");
  }

  const { data, error } = await query;
  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  return NextResponse.json({ ok: true, posts: data ?? [] });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const { data: me } = user
    ? await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle()
    : { data: null };

  const denied = denyUnlessPrivilege(
    { userId: user?.id ?? null, role: (me as Profile | null)?.role },
    "clan_staff",
    {
      unauth: "Sign in required",
      forbid: "Moderator or Clan Admin role required to schedule birthday posts",
    }
  );
  if (denied) return denied;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload" }, { status: 400 });
  }

  const celebrantUserId =
    typeof body.celebrantUserId === "string" ? body.celebrantUserId.trim() : "";
  const title = typeof body.title === "string" ? body.title.trim() : "";
  const caption = typeof body.caption === "string" ? body.caption.trim() : "";
  const celebrationDate =
    typeof body.celebrationDate === "string" ? body.celebrationDate.trim() : "";
  const mediaItems = sanitizeBirthdayMediaItems(body.mediaItems, user?.id);
  const idempotencyKey =
    typeof body.idempotencyKey === "string" && body.idempotencyKey.trim().length >= 8
      ? body.idempotencyKey.trim()
      : null;

  if (!idempotencyKey) {
    return NextResponse.json(
      { error: "A stable idempotencyKey is required. Reuse the same key when retrying this schedule request." },
      { status: 400 }
    );
  }

  if (!celebrantUserId || !title || !celebrationDate) {
    return NextResponse.json(
      { error: "celebrantUserId, title, and celebrationDate (YYYY-MM-DD) are required" },
      { status: 400 }
    );
  }

  let publishAt: string;
  try {
    publishAt =
      typeof body.publishAt === "string" && body.publishAt.trim()
        ? new Date(body.publishAt).toISOString()
        : lagosMidnightIsoForDate(celebrationDate);
  } catch {
    return NextResponse.json(
      { error: "Invalid celebrationDate or publishAt timestamp" },
      { status: 400 }
    );
  }

  const db = createServiceRoleClient() ?? supabase;
  const { data: celebrant } = await db
    .from("profiles")
    .select("id")
    .eq("id", celebrantUserId)
    .maybeSingle();

  if (!celebrant) {
    return NextResponse.json(
      { error: "Tagged celebrant membership profile not found" },
      { status: 404 }
    );
  }

  // Idempotent lookup first
  const { data: existing } = await db
    .from("trc_birthday_posts")
    .select("*")
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();

  if (existing) {
    return NextResponse.json({ ok: true, replayed: true, post: existing });
  }

  const { data: created, error } = await db
    .from("trc_birthday_posts")
    .insert({
      celebrant_user_id: celebrantUserId,
      created_by_user_id: user!.id,
      celebration_date: celebrationDate,
      timezone: "Africa/Lagos",
      publish_at: publishAt,
      status: "SCHEDULED",
      title,
      caption,
      media_items: mediaItems,
      idempotency_key: idempotencyKey,
    })
    .select(
      "*, celebrant:profiles!trc_birthday_posts_celebrant_user_id_fkey(id, username, display_name, avatar_url, tiktok_handle), author:profiles!trc_birthday_posts_created_by_user_id_fkey(id, username, display_name, role)"
    )
    .single();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, replayed: false, post: created }, { status: 201 });
}
