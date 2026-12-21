import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { normalizePrivacySettings } from "@/lib/public-profile";

function cleanString(value: unknown, maxLen: number): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  if (!trimmed) return null;
  return trimmed.slice(0, maxLen);
}

function cleanInterests(value: unknown): string[] | undefined {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) return undefined;
  const deduped = new Set<string>();
  for (const item of value) {
    if (typeof item !== "string") continue;
    const trimmed = item.trim().slice(0, 32);
    if (trimmed) deduped.add(trimmed);
    if (deduped.size >= 12) break;
  }
  return Array.from(deduped);
}

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid profile payload" }, { status: 400 });
  }

  const update: Record<string, unknown> = {};

  if (typeof body.hide_from_leaderboards === "boolean") {
    update.hide_from_leaderboards = body.hide_from_leaderboards;
  }

  const displayName = cleanString(body.display_name, 64);
  if (displayName !== undefined && displayName !== null) {
    update.display_name = displayName;
  }

  const bio = cleanString(body.bio, 500);
  if (bio !== undefined) update.bio = bio;

  const ageDisplay = cleanString(body.age_display, 16);
  if (ageDisplay !== undefined) update.age_display = ageDisplay;

  const educationLevel = cleanString(body.education_level, 80);
  if (educationLevel !== undefined) update.education_level = educationLevel;

  const profession = cleanString(body.profession, 80);
  if (profession !== undefined) update.profession = profession;

  const city = cleanString(body.city, 64);
  if (city !== undefined) update.city = city;

  const country = cleanString(body.country, 64);
  if (country !== undefined) update.country = country;

  const stateOfOrigin = cleanString(body.state_of_origin, 64);
  if (stateOfOrigin !== undefined) update.state_of_origin = stateOfOrigin;

  const residenceState = cleanString(body.residence_state, 64);
  if (residenceState !== undefined) update.residence_state = residenceState;

  const tiktokHandle = cleanString(body.tiktok_handle, 64);
  if (tiktokHandle !== undefined) {
    update.tiktok_handle =
      tiktokHandle === null
        ? null
        : tiktokHandle.startsWith("@")
          ? tiktokHandle
          : `@${tiktokHandle}`;
  }

  if (body.avatar_url === null) {
    update.avatar_url = null;
  } else if (
    typeof body.avatar_url === "string" &&
    (body.avatar_url.startsWith("https://") || body.avatar_url.startsWith("/api/media/"))
  ) {
    update.avatar_url = body.avatar_url;
  }

  const interests = cleanInterests(body.interests);
  if (interests !== undefined) update.interests = interests;

  if (body.privacy_settings && typeof body.privacy_settings === "object") {
    const { data: existing } = await supabase
      .from("profiles")
      .select("privacy_settings")
      .eq("id", user.id)
      .maybeSingle();

    const current = normalizePrivacySettings(
      (existing?.privacy_settings as Record<string, boolean> | undefined) ?? undefined,
    );
    const incoming = body.privacy_settings as Record<string, unknown>;
    update.privacy_settings = {
      show_age:
        typeof incoming.show_age === "boolean" ? incoming.show_age : current.show_age,
      show_education:
        typeof incoming.show_education === "boolean"
          ? incoming.show_education
          : current.show_education,
      show_profession:
        typeof incoming.show_profession === "boolean"
          ? incoming.show_profession
          : current.show_profession,
      show_activity:
        typeof incoming.show_activity === "boolean"
          ? incoming.show_activity
          : current.show_activity,
      show_gifts:
        typeof incoming.show_gifts === "boolean" ? incoming.show_gifts : current.show_gifts,
      discoverable:
        typeof incoming.discoverable === "boolean"
          ? incoming.discoverable
          : current.discoverable,
      allow_dm_requests:
        typeof incoming.allow_dm_requests === "boolean"
          ? incoming.allow_dm_requests
          : current.allow_dm_requests,
      mute_reactions:
        typeof incoming.mute_reactions === "boolean"
          ? incoming.mute_reactions
          : current.mute_reactions,
    };
  }

  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: "No valid profile fields provided" }, { status: 400 });
  }

  let { data, error } = await supabase
    .from("profiles")
    .update(update)
    .eq("id", user.id)
    .select("*")
    .single();

  if (error && (error.code === "42703" || error.code === "PGRST204" || /column .* does not exist|could not find/i.test(error.message))) {
    const coreUpdate: Record<string, unknown> = { ...update };
    delete coreUpdate.age_display;
    delete coreUpdate.education_level;
    delete coreUpdate.profession;
    delete coreUpdate.interests;
    delete coreUpdate.privacy_settings;
    delete coreUpdate.hide_from_leaderboards;

    if (Object.keys(coreUpdate).length > 0) {
      const retry = await supabase
        .from("profiles")
        .update(coreUpdate)
        .eq("id", user.id)
        .select("*")
        .single();
      data = retry.data;
      error = retry.error;
    }
  }

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, profile: data });
}

export async function DELETE() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Sign in required" }, { status: 401 });
  }

  const { error } = await supabase
    .from("profiles")
    .update({ avatar_url: null })
    .eq("id", user.id);

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return NextResponse.json({ ok: true, avatar_url: null });
}
