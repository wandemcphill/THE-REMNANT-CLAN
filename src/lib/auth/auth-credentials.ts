/** Client-side username/password checks before hitting Supabase auth. */

export type AuthCredentialError =
  | "username_invalid"
  | "password_too_short";

export type AuthIdentifier =
  | { ok: true; kind: "username" | "email"; value: string }
  | { ok: false; error: string; code: "identifier_invalid" };

const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,32}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function cleanClanUsername(raw: string): string {
  return raw.trim().replace(/^@/, "");
}

/** Escape SQL LIKE metacharacters before passing a value to PostgREST ilike(). */
export function escapePostgresLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

export function isValidAuthEmail(raw: string): boolean {
  const email = raw.trim();
  return email.length <= 254 && EMAIL_RE.test(email);
}

/** Login accepts either a TRC username (optionally prefixed with @) or an email. */
export function resolveAuthIdentifier(raw: string): AuthIdentifier {
  const trimmed = raw.trim();
  if (!trimmed) {
    return {
      ok: false,
      code: "identifier_invalid",
      error: "Enter your TRC username or email address.",
    };
  }

  // @username remains a username; other values containing @ are treated as email.
  if (!trimmed.startsWith("@") && trimmed.includes("@")) {
    if (isValidAuthEmail(trimmed)) {
      return { ok: true, kind: "email", value: trimmed.toLowerCase() };
    }
    return {
      ok: false,
      code: "identifier_invalid",
      error: "Enter a valid email address.",
    };
  }

  const username = cleanClanUsername(trimmed);
  if (!USERNAME_RE.test(username)) {
    return {
      ok: false,
      code: "identifier_invalid",
      error: "Enter a valid TRC username or email address.",
    };
  }

  return { ok: true, kind: "username", value: username };
}

export function validateAuthCredentials(options: {
  username: string;
  password: string;
}): { ok: true; username: string } | { ok: false; error: string; code: AuthCredentialError } {
  const username = cleanClanUsername(options.username);
  if (!USERNAME_RE.test(username)) {
    return {
      ok: false,
      code: "username_invalid",
      error: "Username must be 3–32 characters (letters, numbers, _, ., -).",
    };
  }
  if ([...options.password].length < 6) {
    return {
      ok: false,
      code: "password_too_short",
      error: "Password must contain at least 6 characters. Letters, words, numbers or a mix are accepted.",
    };
  }
  return { ok: true, username };
}


/** Create a readable public TRC username from an email local-part. */
export function usernameBaseFromEmail(rawEmail: string): string {
  const localPart = rawEmail.trim().toLowerCase().split("@")[0] ?? "";
  const cleaned = localPart
    .replace(/[^a-z0-9_.-]/g, "")
    .replace(/^[._-]+|[._-]+$/g, "")
    .slice(0, 32);
  return cleaned.length >= 3 ? cleaned : `member_${cleaned || "trc"}`.slice(0, 32);
}
