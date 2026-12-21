import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { isClanAdmin } from "@/lib/clan-config";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!profile) return NextResponse.json({ error: "TRC profile not found" }, { status: 403 });

  const form = await request.formData();
  const file = form.get("file");
  if (!(file instanceof File)) return NextResponse.json({ error: "Choose an image file" }, { status: 400 });
  const allowed = new Map([["image/jpeg","jpg"],["image/png","png"],["image/webp","webp"],["image/avif","avif"]]);
  const ext = allowed.get(file.type);
  if (!ext) return NextResponse.json({ error: "Only JPG, PNG, WebP or AVIF images are accepted" }, { status: 415 });
  if (file.size <= 0 || file.size > 5 * 1024 * 1024) return NextResponse.json({ error: "Image must be 5 MB or smaller" }, { status: 413 });

  const svc = createServiceRoleClient();
  if (!svc) return NextResponse.json({ error: "Image storage is unavailable" }, { status: 503 });
  const path = `sponsored-giveaways/${user.id}/${randomUUID()}.${ext}`;
  const { error } = await svc.storage.from("trc-media").upload(path, file, {
    contentType: file.type, upsert: false, cacheControl: "31536000"
  });
  if (error) return NextResponse.json({ error: "Could not store sponsor image" }, { status: 500 });
  const { data } = svc.storage.from("trc-media").getPublicUrl(path);
  return NextResponse.json({ url: data.publicUrl });
}
