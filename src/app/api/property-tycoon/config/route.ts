import { NextResponse } from "next/server";
import { propertyTycoonEnabled, readLimited, withService } from "@/lib/property-tycoon/http";

export const runtime = "nodejs";

/** Non-secret feature flags so the hub can hide or disable what the server will refuse anyway. */
export async function GET(request: Request) {
  const limited = readLimited(request);
  if (limited) return limited;
  if (!propertyTycoonEnabled()) {
    return NextResponse.json({ ok: true, enabled: false, realValueEnabled: false });
  }
  return withService(async (svc) => NextResponse.json({ ok: true, ...svc.publicConfig() }));
}
