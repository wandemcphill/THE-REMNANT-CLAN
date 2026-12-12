import { NextResponse } from "next/server";
import { createServiceRoleClient } from "@/lib/automation-auth";

export async function POST(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const cleanSlug = typeof slug === "string" ? slug.trim() : "";
  if (!cleanSlug) {
    return NextResponse.json({ ok: false }, { status: 400 });
  }

  const svc = createServiceRoleClient();
  if (!svc) {
    return NextResponse.json({ ok: false }, { status: 503 });
  }

  const { data: row } = await svc
    .from("trc_accomplishments")
    .select("id, share_clicks, is_public")
    .eq("share_slug", cleanSlug)
    .maybeSingle();

  if (!row || !row.is_public) {
    return NextResponse.json({ ok: false }, { status: 404 });
  }

  await svc
    .from("trc_accomplishments")
    .update({ share_clicks: (row.share_clicks ?? 0) + 1 })
    .eq("id", row.id);

  return NextResponse.json({ ok: true });
}
