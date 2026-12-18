import { NextResponse } from "next/server";
import { AjoDomainError, AjoFeatureDisabledError } from "@/lib/ajo/errors";
import { isAjoFeatureEnabled, isAjoLiveFinancialsEnvEnabled } from "@/lib/ajo/config";

export async function readJsonBody(
  request: Request
): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > 64 * 1024) {
    throw new AjoDomainError("BODY_TOO_LARGE", "Request payload too large.", 413);
  }
  if (!text.trim()) return {};
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
      throw new Error("not object");
    }
    return parsed as Record<string, unknown>;
  } catch {
    throw new AjoDomainError("INVALID_JSON", "Invalid JSON payload.", 400);
  }
}

export function jsonOk(data: unknown, status = 200): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: { "cache-control": "no-store" },
  });
}

export function toAjoErrorResponse(err: unknown): NextResponse {
  if (err instanceof AjoFeatureDisabledError) {
    return NextResponse.json(
      { ok: false, code: err.code, error: err.message },
      { status: err.httpStatus, headers: { "cache-control": "no-store" } }
    );
  }
  if (err instanceof AjoDomainError) {
    return NextResponse.json(
      {
        ok: false,
        code: err.code,
        error: err.message,
        ...(err.details ? { details: err.details } : {}),
      },
      { status: err.httpStatus, headers: { "cache-control": "no-store" } }
    );
  }
  console.error("[ajo:api]", err instanceof Error ? err.message : err);
  return NextResponse.json(
    { ok: false, code: "INTERNAL_ERROR", error: "An unexpected Ajo error occurred." },
    { status: 500, headers: { "cache-control": "no-store" } }
  );
}

export function ajoFeatureMeta() {
  return {
    featureEnabled: isAjoFeatureEnabled(),
    liveFinancialsEnabled: isAjoLiveFinancialsEnvEnabled(),
  };
}
