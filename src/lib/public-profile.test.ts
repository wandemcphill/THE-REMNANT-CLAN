import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  HIDDEN_PROFILE_FIELDS,
  PUBLIC_PROFILE_COLUMNS,
  PUBLIC_PROFILE_FIELDS,
} from "./public-profile";

// Snapshot of public.profiles columns on the live database (2026-12-09).
// If a column is added, this test fails until it is classified below, so no new
// profile field becomes readable by anonymous visitors by accident.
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

  it("keeps the PRD-hidden personal fields hidden", () => {
    for (const field of [
      "birth_day",
      "birth_month",
      "loyalty_points",
      "daily_streak",
      "raffle_tickets",
      "referred_by",
      "referrals_count",
      "tiktok_followers",
      "seal_serial_code",
      "residence_state",
      "state_of_origin",
    ]) {
      expect(HIDDEN_PROFILE_FIELDS).toContain(field);
    }
  });

  it("migration 20261249 grants anon exactly the public columns", () => {
    const sql = readFileSync(
      join(process.cwd(), "supabase", "migrations", "20261249_profiles_anon_public_columns.sql"),
      "utf8",
    );
    const match = sql.match(/grant select \(([\s\S]*?)\) on table public\.profiles to anon;/);
    expect(match).not.toBeNull();
    const granted = match![1]
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .sort();
    expect(granted).toEqual([...PUBLIC_PROFILE_FIELDS].sort());
  });

  it("builds a select list without wildcards or duplicates", () => {
    const parts = PUBLIC_PROFILE_COLUMNS.split(", ");
    expect(parts).not.toContain("*");
    expect(new Set(parts).size).toBe(parts.length);
    expect(parts.length).toBe(PUBLIC_PROFILE_FIELDS.length);
  });
});
