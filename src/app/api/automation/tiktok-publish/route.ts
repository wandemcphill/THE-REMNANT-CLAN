import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isClanStaff } from "@/lib/clan-config";
import type { Profile } from "@/types/database";

/**
 * Direct TikTok Content Posting API Bridge for Contestant Q&A Profiles.
 * If TIKTOK_ACCESS_TOKEN is configured, posts the Contestant Spotlight Photo Carousel
 * straight to TikTok via Official TikTok Content Posting API v2; otherwise returns
 * ready-to-share caption + TikTok Studio handoff metadata (zero paid API required).
 */
export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }

  const { data: me } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  if (!me || !isClanStaff((me as Profile).role)) {
    return NextResponse.json({ ok: false, error: "Forbidden" }, { status: 403 });
  }

  const body = await req.json();
  const caption = String(body.caption || "").trim();
  const imageUrls: string[] = Array.isArray(body.imageUrls)
    ? body.imageUrls.filter(Boolean)
    : [];

  const accessToken = process.env.TIKTOK_ACCESS_TOKEN;

  if (accessToken && imageUrls.length > 0) {
    const resp = await fetch(
      "https://open.tiktokapis.com/v2/post/publish/content/init/",
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json; charset=UTF-8",
        },
        body: JSON.stringify({
          post_info: {
            title: caption.slice(0, 90),
            description: caption,
            privacy_level: "PUBLIC_TO_EVERYONE",
            auto_add_music: true,
          },
          source_info: {
            source: "PULL_FROM_URL",
            photo_cover_index: 0,
            photo_images: imageUrls,
          },
          post_mode: "DIRECT_POST",
          media_type: "PHOTO",
        }),
      }
    ).catch(() => null);

    if (resp?.ok) {
      const json = await resp.json();
      return NextResponse.json({
        ok: true,
        mode: "direct_tiktok_api",
        publishId: json?.data?.publish_id || null,
      });
    }
  }

  return NextResponse.json({
    ok: true,
    mode: "studio_carousel_handoff",
    studioUploadUrl: "https://www.tiktok.com/tiktokstudio/upload",
  });
}
