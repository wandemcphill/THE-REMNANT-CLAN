export type AuthMode = "register" | "login";

/** Turn common Supabase Auth failures into next steps a member can act on. */
export function friendlyAuthError(error: unknown, mode: AuthMode): string {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "Authentication failed. Please try again.";

  const normalized = message.toLowerCase();

  if (
    normalized.includes("password is known to be weak") ||
    (normalized.includes("password") &&
      (normalized.includes("weak") || normalized.includes("easy to guess")))
  ) {
    return "The connected authentication provider flagged that password. TRC requires six characters and no special mix; project password-leak protection may still reject passwords reported in a known breach."
  }

  if (
    normalized.includes("email") &&
    (normalized.includes("already registered") ||
      normalized.includes("already exists") ||
      normalized.includes("duplicate key"))
  ) {
    return "That email address is already linked to a TRC account. Sign in with it or use the username associated with that account.";
  }

  if (
    normalized.includes("already registered") ||
    normalized.includes("already exists") ||
    normalized.includes("duplicate key")
  ) {
    return "That username is already in use. Choose another username, or switch to Sign In if you already have an account.";
  }

  if (
    normalized.includes("rate limit") ||
    normalized.includes("too many requests")
  ) {
    return "Too many attempts were made in a short time. Please wait a little and try again.";
  }

  if (mode === "login" && normalized.includes("invalid login credentials")) {
    return "That username and password do not match. Check both and try again.";
  }

  return message;
}
