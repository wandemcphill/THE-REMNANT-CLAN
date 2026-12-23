import { createClient } from "@/lib/supabase/server";

/** Display name for the signed-in viewer, passed to the game for the offline profile. Never an email address. */
export function viewerDisplayName(user: { user_metadata?: Record<string, unknown> | null } | null | undefined): string {
  const meta = user?.user_metadata ?? {};
  for (const key of ["display_name", "full_name", "username", "name", "user_name"]) {
    const v = meta[key];
    if (typeof v === "string" && v.trim()) return v.trim().slice(0, 24);
  }
  return "Player 1";
}

/** Read the canonical, moderation-safe profile image for offline practice. */
export async function viewerProfilePhotoUrl(
  user: { id: string; user_metadata?: Record<string, unknown> | null } | null | undefined,
): Promise<string> {
  if (!user?.id) return "";
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("profiles")
      .select("avatar_url, profile_photo_flagged")
      .eq("id", user.id)
      .maybeSingle();
    if (!error && data) {
      if (data.profile_photo_flagged === true) return "";
      const url = data.avatar_url;
      if (typeof url === "string" && url.startsWith("https://")) return url;
      return "";
    }
  } catch {
    // Fall through to auth metadata if the optional profile lookup is unavailable.
  }
  const meta = user.user_metadata ?? {};
  for (const key of ["avatar_url", "picture", "photo_url"]) {
    const value = meta[key];
    if (typeof value === "string" && /^https:\/\//i.test(value)) return value;
  }
  return "";
}

/** Canonical TRC username for game labels; metadata is only a fallback when no profile record is available. */
export async function viewerUsername(
  user: { id: string; user_metadata?: Record<string, unknown> | null } | null | undefined,
): Promise<string | null> {
  if (!user?.id) return null;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.from("profiles").select("username").eq("id", user.id).maybeSingle();
    if (!error && data) {
      const username = typeof data.username === "string" ? data.username.trim().replace(/^@/, "") : "";
      return username || null;
    }
  } catch {
    // Use the authenticated profile claim only when the profile lookup itself is unavailable.
  }
  const metadata = user.user_metadata ?? {};
  const username = metadata.username ?? metadata.user_name;
  return typeof username === "string" && username.trim() ? username.trim().replace(/^@/, "").slice(0, 40) : null;
}
