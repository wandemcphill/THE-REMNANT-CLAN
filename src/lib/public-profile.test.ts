import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  deriveFallbackMediaUrl,
  HIDDEN_PROFILE_FIELDS,
  isMissingProfileExpansionColumnError,
  normalizePrivacySettings,
  PUBLIC_PROFILE_COLUMNS,
  PUBLIC_PROFILE_FIELDS,
  projectPlayerProfileCard,
  resolvePublicMediaUrl,
} from "./public-profile";

const DB_PROFILE_COLUMNS = [
  "id",
  "username",
  "display_name",
  "tiktok_handle",
  "role",
  "is_subscriber",
  "is_verified",
  "avatar_url",
  "cover_url",
  "bio",
  "birth_day",
  "birth_month",
  "city",
  "country",
  "social_links",
  "business_name",
  "business_category",
  "business_description",
  "business_products",
  "loyalty_points",
  "raffle_tickets",
  "daily_streak",
  "last_checkin_date",
  "top_gifter_rank",
  "gifter_coins_manual",
  "gifter_level",
  "seal_serial_code",
  "badges",
  "created_at",
  "updated_at",
  "referred_by",
  "referrals_count",
  "tiktok_followers",
  "tiktok_likes",
  "tiktok_following",
  "tiktok_bio",
  "tiktok_synced_at",
  "is_destiny_helper",
  "destiny_helper_coins",
  "destiny_helper_blessings_count",
  "state_of_origin",
  "residence_state",
  "age_display",
  "education_level",
  "profession",
  "interests",
  "privacy_settings",
  "player_level",
  "gifter_tier",
  "gifter_eligible_spend_trc",
  "follower_count",
  "following_count",
  "hide_from_leaderboards",
  "profile_photo_flagged",
];

describe("public profile column classification", () => {
  it("classifies every database profile column exactly once", () => {
    const classified = [...PUBLIC_PROFILE_FIELDS, ...HIDDEN_PROFILE_FIELDS].sort();
    expect(classified).toEqual([...DB_PROFILE_COLUMNS].sort());
  });

  it("never exposes a hidden field", () => {
    for (const hidden of HIDDEN_PROFILE_FIELDS) {
      expect(PUBLIC_PROFILE_FIELDS).not.toContain(hidden);
    }
  });

  it("keeps the PRD-hidden and sensitive fields hidden from anon table grants", () => {
    for (const field of [
      "birth_day",
      "birth_month",
      "education_level",
      "profession",
      "privacy_settings",
      "loyalty_points",
      "daily_streak",
      "raffle_tickets",
      "referred_by",
      "referrals_count",
      "tiktok_followers",
      "seal_serial_code",
      "residence_state",
      "state_of_origin",
      "age_display",
      "gifter_eligible_spend_trc",
      "profile_photo_flagged",
    ]) {
      expect(HIDDEN_PROFILE_FIELDS).toContain(field);
    }
  });

  it("the targeted migration revokes broad profile reads and grants only public columns", () => {
    const migration = readFileSync(
      join(
        process.cwd(),
        "supabase",
        "migrations",
        "20261415_trc_targeted_profile_privacy_finance_hardening.sql",
      ),
      "utf8",
    );
    const revokedTableRead =
      /revoke select on table public\.profiles from public, anon, authenticated;/i;
    const revokePrivateColumns = migration.match(
      /revoke select \(([\s\S]*?)\) on table public\.profiles from anon, authenticated;/i,
    );
    const grantPublicColumns = migration.match(
      /grant select \(([\s\S]*?)\) on table public\.profiles to anon, authenticated;/i,
    );

    expect(migration).toMatch(revokedTableRead);
    expect(revokePrivateColumns).not.toBeNull();
    expect(grantPublicColumns).not.toBeNull();

    const granted = grantPublicColumns![1]
      .split(",")
      .map((column) => column.trim())
      .filter(Boolean)
      .sort();
    const revoked = revokePrivateColumns![1]
      .split(",")
      .map((column) => column.trim())
      .filter(Boolean);
    expect(granted).toEqual([...PUBLIC_PROFILE_FIELDS].sort());
    expect(revoked).toEqual(
      expect.arrayContaining(["age_display", "education_level", "profession", "privacy_settings"]),
    );
  });

  it("keeps private profile reads behind self/admin RPCs and filters directory visibility", () => {
    const migration = readFileSync(
      join(
        process.cwd(),
        "supabase",
        "migrations",
        "20261415_trc_targeted_profile_privacy_finance_hardening.sql",
      ),
      "utf8",
    );

    expect(migration).toMatch(/create or replace function public\.trc_get_my_profile\(\)/i);
    expect(migration).toMatch(/v_user_id uuid := auth\.uid\(\)/i);
    expect(migration).toMatch(/create or replace function public\.trc_list_directory_profiles\(\)/i);
    expect(migration).toMatch(/privacy_settings ->> 'discoverable'/i);
    expect(migration).toMatch(/create or replace function public\.trc_admin_list_profiles\(\)/i);
    expect(migration).toMatch(/private\.is_admin\(\)/i);
    expect(migration).toMatch(/create or replace function public\.trc_list_birthday_profiles\(\)/i);
    expect(migration).toMatch(/show_birthday/i);
    expect(migration).toMatch(/create or replace function public\.trc_get_profile_sync_states\(p_user_ids uuid\[\]\)/i);
    expect(migration).toMatch(/create or replace function public\.trc_list_referral_leaderboard\(\)/i);
    expect(migration).toMatch(/create or replace function public\.trc_list_my_referrals\(\)/i);
  });

  it("defaults birthday sharing to off", () => {
    expect(normalizePrivacySettings().show_birthday).toBe(false);
    expect(normalizePrivacySettings({ show_birthday: true }).show_birthday).toBe(true);
  });

  it("builds a select list without wildcards or duplicates", () => {
    const parts = PUBLIC_PROFILE_COLUMNS.split(", ");
    expect(parts).not.toContain("*");
    expect(new Set(parts).size).toBe(parts.length);
    expect(parts.length).toBe(PUBLIC_PROFILE_FIELDS.length);
  });

  it("projects player profile cards honoring privacy flags and hiding birth fields", () => {
    const base = {
      id: "u-1",
      username: "tunde",
      display_name: "Tunde K.",
      role: "member" as const,
      age_display: "24",
      education_level: "B.Sc. Engineering",
      profession: "Product Designer",
      birth_day: 14,
      birth_month: 8,
      privacy_settings: {
        show_age: false,
        show_education: true,
        show_profession: false,
        show_activity: true,
        show_gifts: false,
        discoverable: true,
        allow_dm_requests: true,
        mute_reactions: false,
      },
      player_level: 19,
      gifter_tier: 2,
      follower_count: 14,
      following_count: 9,
    };

    const anonCard = projectPlayerProfileCard(base, { viewerId: null });
    expect(anonCard.age_display).toBeNull();
    expect(anonCard.education_level).toBe("B.Sc. Engineering");
    expect(anonCard.profession).toBeNull();
    expect((anonCard as unknown as Record<string, unknown>).birth_day).toBeUndefined();

    const selfCard = projectPlayerProfileCard(base, { viewerId: "u-1" });
    expect(selfCard.age_display).toBe("24");
    expect(selfCard.profession).toBe("Product Designer");
  });

  it("rewrites private R2 S3 endpoints, drops blob URLs, and derives first-party fallbacks", () => {
    expect(resolvePublicMediaUrl("blob:https://theremnantclan.com/123")).toBeNull();
    expect(
      resolvePublicMediaUrl(
        "https://abc123.r2.cloudflarestorage.com/trc-media/4e06b4c8-9006-456e-8364-32526d418e69/avatar-1.webp",
      ),
    ).toBe("/api/media/r2/4e06b4c8-9006-456e-8364-32526d418e69/avatar-1.webp");

    expect(
      deriveFallbackMediaUrl(
        "https://jjpuqygbteoqeutgvuab.supabase.co/storage/v1/object/public/trc-media/4e06b4c8-9006-456e-8364-32526d418e69/pic-2.webp",
      ),
    ).toBe("/api/media/supabase/4e06b4c8-9006-456e-8364-32526d418e69/pic-2.webp");

    expect(
      deriveFallbackMediaUrl(
        "https://pub-123.r2.dev/4e06b4c8-9006-456e-8364-32526d418e69/pic-3.webp",
      ),
    ).toBe("/api/media/r2/4e06b4c8-9006-456e-8364-32526d418e69/pic-3.webp");

    expect(
      isMissingProfileExpansionColumnError({
        code: "42703",
        message: "column profiles_1.education_level does not exist",
      }),
    ).toBe(true);
  });
});
