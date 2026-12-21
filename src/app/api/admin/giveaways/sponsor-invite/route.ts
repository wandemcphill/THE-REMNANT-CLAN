import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { isClanAdmin } from "@/lib/clan-config";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in required" }, { status: 401 });

  const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).maybeSingle();
  if (!profile || !isClanAdmin(profile.role)) {
    return NextResponse.json({ error: "Admin access required" }, { status: 403 });
  }

  let payload: unknown;
  try { payload = await request.json(); }
  catch { return NextResponse.json({ error: "Invalid request body" }, { status: 400 }); }
  const email = typeof (payload as { email?: unknown })?.email === "string"
    ? (payload as { email: string }).email.trim().toLowerCase()
    : "";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Enter a valid email address for the sponsor" }, { status: 400 });
  }

  const service = createServiceRoleClient();
  if (!service) return NextResponse.json({ error: "Secure account invitation is unavailable" }, { status: 503 });

  const { data, error } = await service.auth.admin.inviteUserByEmail(email, {
    data: { name: "OBA NIMLAN", full_name: "OBA NIMLAN", display_name: "OBA NIMLAN", account_origin: "sponsored_giveaway_sponsor" }
  });
  if (error) {
    const message = /already registered|already exists|user already/i.test(error.message)
      ? "An account may already exist for this email. Ask OBA to use the normal sign-in or password-reset flow."
      : "Could not send the sponsor invitation. Check the email and Supabase email delivery configuration.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
  return NextResponse.json({ invited: true, user_id: data.user?.id ?? null });
}
