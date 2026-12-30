import { createClient } from "@/lib/supabase/client";

export const AUTH_FUNNEL_EVENT_NAMES = [
  "page_view",
  "form_started",
  "attempted",
  "failed",
  "succeeded",
  "pending_verification",
  "email_confirmed",
] as const;

export type AuthFunnelEventName = (typeof AUTH_FUNNEL_EVENT_NAMES)[number];
export type AuthFunnelFlow = "site" | "signup" | "login";
export type AuthIdentifierKind = "username" | "email";

export type AuthFunnelErrorCode =
  | "username_invalid"
  | "password_too_short"
  | "email_invalid"
  | "identifier_invalid"
  | "username_taken"
  | "rate_limited"
  | "email_already_registered"
  | "invalid_credentials"
  | "email_not_confirmed"
  | "network_error"
  | "email_confirmation_failed"
  | "auth_provider_rejected"
  | "other";

const SESSION_STORAGE_KEY = "trc:auth-funnel-session:v1";
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function createSessionUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === "x" ? random : (random & 0x3) | 0x8).toString(16);
  });
}

/** A session-scoped random identifier; it contains no device or account information. */
export function getAuthFunnelSessionId(): string | null {
  if (typeof window === "undefined") return null;

  try {
    const existing = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (existing && UUID_RE.test(existing)) return existing;

    const created = createSessionUuid();
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, created);
    return created;
  } catch {
    return null;
  }
}

export function isAuthFunnelSessionId(value: string | null): value is string {
  return Boolean(value && UUID_RE.test(value));
}

/**
 * Best-effort analytics only. Never send identifiers, email addresses,
 * passwords, raw Auth messages, or form contents to the funnel table.
 */
export async function recordAuthFunnelEvent(
  eventName: AuthFunnelEventName,
  flow: AuthFunnelFlow,
  details: {
    identifierKind?: AuthIdentifierKind;
    errorCode?: AuthFunnelErrorCode;
    userId?: string | null;
  } = {}
): Promise<void> {
  const sessionId = getAuthFunnelSessionId();
  if (!sessionId) return;

  try {
    const client = createClient();
    await (client as any).from("trc_auth_funnel_events").insert({
      session_id: sessionId,
      flow,
      event_name: eventName,
      identifier_kind: details.identifierKind ?? null,
      error_code: details.errorCode ?? null,
      user_id: details.userId ?? null,
    });
  } catch {
    // Funnel telemetry must never block account creation or sign-in.
  }
}

export function classifyAuthFunnelError(error: unknown): AuthFunnelErrorCode {
  const message =
    error instanceof Error
      ? error.message.toLowerCase()
      : typeof error === "string"
        ? error.toLowerCase()
        : "";

  if (message.includes("email not confirmed") || message.includes("not confirmed")) {
    return "email_not_confirmed";
  }
  if (message.includes("rate limit") || message.includes("too many requests")) {
    return "rate_limited";
  }
  if (message.includes("email") && (message.includes("already") || message.includes("exists") || message.includes("duplicate"))) {
    return "email_already_registered";
  }
  if (
    message.includes("username is already") ||
    message.includes("already registered") ||
    message.includes("duplicate key")
  ) {
    return "username_taken";
  }
  if (
    message.includes("invalid login credentials") ||
    message.includes("invalid username or password") ||
    message.includes("invalid username or email")
  ) {
    return "invalid_credentials";
  }
  if (
    message.includes("network") ||
    message.includes("fetch failed") ||
    message.includes("failed to fetch") ||
    message.includes("timeout")
  ) {
    return "network_error";
  }
  if (message.includes("password") && message.includes("6 characters")) {
    return "password_too_short";
  }
  return message ? "auth_provider_rejected" : "other";
}
