import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/automation-auth";
import { otpHmac, requestPhoneVerification } from "@/lib/communications/phone-flow";

export async function POST(req: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const service = createServiceRoleClient();
  if (!service) {
    return NextResponse.json({ ok: false, error: "service role is not configured" }, { status: 503 });
  }
  const body = await req.json().catch(() => ({}));
  const action = String(body.action || "request");
  const phone = String(body.phone || "");

  if (action === "confirm") {
    const pepper = process.env.TRC_OTP_PEPPER || "";
    const code = String(body.code || "").trim();
    if (!pepper || !/^\d{6}$/.test(code)) {
      return NextResponse.json({ ok: false, verified: false, error: "invalid phone verification" }, { status: 400 });
    }
    const { data, error } = await service.rpc("trc_comm_phone_otp_confirm", {
      p_user_id: user.id,
      p_phone: phone,
      p_code_hmac: otpHmac(code, pepper),
    });
    if (error) return NextResponse.json({ ok: false, verified: false, error: error.message }, { status: 400 });
    const verified = Boolean((data as { verified?: boolean } | null)?.verified);
    return NextResponse.json({
      ok: verified,
      verified,
      phone_e164: (data as { phone_e164?: string } | null)?.phone_e164 || null,
      reason: verified ? null : (data as { reason?: string } | null)?.reason || "mismatch",
    });
  }

  const result = await requestPhoneVerification({
    userId: user.id,
    phone,
    reserve: async (userId, rawPhone) => {
      const { data, error } = await service.rpc("trc_comm_phone_otp_reserve", {
        p_user_id: userId,
        p_phone: rawPhone,
      });
      if (error) return { ok: false, reason: error.message };
      return (data || { ok: false }) as { ok?: boolean; reason?: string; phone_e164?: string };
    },
    store: async (userId, rawPhone, hmac) => {
      const { data, error } = await service.rpc("trc_comm_phone_otp_store", {
        p_user_id: userId,
        p_phone: rawPhone,
        p_code_hmac: hmac,
      });
      if (error) return { stored: false, reason: error.message };
      return (data || { stored: false }) as { stored?: boolean };
    },
  });
  return NextResponse.json(result.body, { status: result.status });
}
