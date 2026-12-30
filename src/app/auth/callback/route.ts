import { NextResponse, type NextRequest } from "next/server";
import { safeNextPath } from "@/lib/presentation";
import { createClient } from "@/lib/supabase/server";

const isAuthFunnelSessionId = (value: string | null): value is string =>
  Boolean(value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value));

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const sessionId = url.searchParams.get("sid");
  const nextPath = safeNextPath(url.searchParams.get("next")) || "/";
  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) {
      const { data } = await supabase.auth.getUser();
      const metadata = data.user?.user_metadata ?? {};
      if (data.user?.id) {
        const profilePatch: Record<string, unknown> = {};
        const stateOfOrigin =
          typeof metadata.state_of_origin === "string"
            ? metadata.state_of_origin.trim()
            : "";
        const socialLink =
          typeof metadata.social_link === "string"
            ? metadata.social_link.trim()
            : "";

        if (stateOfOrigin && stateOfOrigin.length <= 80) {
          profilePatch.state_of_origin = stateOfOrigin;
        }
        if (
          socialLink.length <= 2048 &&
          /^https?:\/\//i.test(socialLink)
        ) {
          profilePatch.social_links = { website: socialLink };
        }
        if (Object.keys(profilePatch).length) {
          try {
            await supabase.from("profiles").update(profilePatch).eq("id", data.user.id);
          } catch {
            // Profile enrichment must not block sign-in after email confirmation.
          }
        }
      }

      const referralUsername =
        typeof metadata.referral_username === "string"
          ? metadata.referral_username.trim()
          : "";
      if (referralUsername) {
        try {
          await supabase.rpc("claim_referral_code", {
            p_referrer_username: referralUsername,
          });
        } catch {
          // Referral attribution must not block an already-confirmed account.
        }
      }

      if (isAuthFunnelSessionId(sessionId)) {
        try {
          const confirmedUserId = data.user?.id ?? null;
          await (supabase as any).from("trc_auth_funnel_events").insert([
            {
              session_id: sessionId,
              flow: "signup",
              event_name: "email_confirmed",
              identifier_kind: "email",
              user_id: confirmedUserId,
            },
            {
              session_id: sessionId,
              flow: "signup",
              event_name: "succeeded",
              identifier_kind: "email",
              user_id: confirmedUserId,
            },
          ]);
        } catch {
          // Confirmation must succeed even if optional funnel telemetry fails.
        }
      }

      return NextResponse.redirect(new URL(nextPath, url.origin));
    }
  }

  if (isAuthFunnelSessionId(sessionId)) {
    try {
      await (supabase as any).from("trc_auth_funnel_events").insert({
        session_id: sessionId,
        flow: "signup",
        event_name: "failed",
        identifier_kind: "email",
        error_code: "email_confirmation_failed",
      });
    } catch {
      // Do not replace the useful recovery page with an analytics failure.
    }
  }

  const recovery = new URL("/auth", url.origin);
  recovery.searchParams.set("mode", "login");
  recovery.searchParams.set("auth_error", "email_confirmation_failed");
  recovery.searchParams.set("next", nextPath);
  return NextResponse.redirect(recovery);
}
