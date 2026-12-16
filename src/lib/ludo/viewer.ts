/** Display name for the signed-in viewer, passed to the game for the offline profile. Never an email address. */
export function viewerDisplayName(user: { user_metadata?: Record<string, unknown> | null } | null | undefined): string {
  const meta = user?.user_metadata ?? {};
  for (const key of ["display_name", "full_name", "username", "name", "user_name"]) {
    const v = meta[key];
    if (typeof v === "string" && v.trim()) return v.trim().slice(0, 24);
  }
  return "Player 1";
}
