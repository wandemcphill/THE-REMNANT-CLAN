/** Client-side username/password checks before hitting Supabase auth. */

export type AuthCredentialError =
  | "username_invalid"
  | "password_too_short";

const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,32}$/;

export function cleanClanUsername(raw: string): string {
  return raw.trim().replace(/^@/, "");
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
