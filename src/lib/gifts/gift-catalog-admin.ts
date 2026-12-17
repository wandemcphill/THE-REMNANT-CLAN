/**
 * Pure validation for admin gift-catalogue writes. The admin API turns these results into
 * `trc_simple_gift_catalog` updates; keeping them here makes every rule unit-testable.
 */

export const GIFT_TIERS = [1, 2, 3, 4] as const;
export const GIFT_AVAILABILITY = ["everywhere", "dm", "live", "games"] as const;
export type GiftAvailability = (typeof GIFT_AVAILABILITY)[number];

export const GIFT_ANIMATION_KEYS = [
  "appreciation",
  "handshake",
  "friendship",
  "star",
  "fire",
  "suya",
  "football",
  "talking-drum",
  "jollof",
  "celebration",
  "trophy",
  "crown",
] as const;

export const GIFT_CATEGORIES = ["general", "respect", "energy", "culture", "celebration", "royalty", "apex"] as const;

export const MAX_GIFT_PRICE_TRC = 10_000_000;

const SLUG = /^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/;
const RASTER_EXT = /\.(webp|png|jpe?g|avif|gif)$/i;

/** Same-origin art paths only (or https CDN). SVG and data/script URLs are never accepted. */
export function isAcceptableGiftAssetUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const url = value.trim();
  if (url.length < 3 || url.length > 400) return false;
  const path = url.split(/[?#]/)[0] ?? "";
  if (!RASTER_EXT.test(path)) return false;
  if (url.startsWith("/") && !url.startsWith("//")) return !url.includes("..");
  return /^https:\/\/[a-z0-9.-]+\/[^\s]*$/i.test(url);
}

export interface GiftItemPatch {
  slug?: string;
  title?: string;
  description?: string;
  asset_url?: string;
  price_trc?: number;
  tier?: number;
  animation_key?: string | null;
  category?: string;
  availability?: GiftAvailability;
  is_active?: boolean;
  sort_order?: number;
}

export type GiftItemParse = { ok: true; patch: GiftItemPatch } | { ok: false; error: string };

export function parseGiftItemInput(body: Record<string, unknown>, mode: "create" | "update"): GiftItemParse {
  const patch: GiftItemPatch = {};

  if (mode === "create") {
    const slug = typeof body.slug === "string" ? body.slug.trim().toLowerCase() : "";
    if (!SLUG.test(slug)) return { ok: false, error: "slug must be 3-40 lowercase letters, numbers or dashes" };
    patch.slug = slug;
  }

  if (body.title !== undefined || mode === "create") {
    const title = typeof body.title === "string" ? body.title.trim() : "";
    if (title.length < 2 || title.length > 60) return { ok: false, error: "title must be 2-60 characters" };
    patch.title = title;
  }
  if (body.description !== undefined) {
    const description = typeof body.description === "string" ? body.description.trim() : "";
    if (description.length > 240) return { ok: false, error: "description is limited to 240 characters" };
    patch.description = description;
  }
  if (body.asset_url !== undefined || mode === "create") {
    if (!isAcceptableGiftAssetUrl(body.asset_url)) {
      return { ok: false, error: "asset_url must be a same-origin or https raster image (webp, png, jpg, avif, gif); SVG is not allowed" };
    }
    patch.asset_url = (body.asset_url as string).trim();
  }
  if (body.price_trc !== undefined || mode === "create") {
    const price = Number(body.price_trc);
    if (!Number.isFinite(price) || price <= 0 || price > MAX_GIFT_PRICE_TRC) {
      return { ok: false, error: `price_trc must be greater than 0 and at most ${MAX_GIFT_PRICE_TRC}` };
    }
    patch.price_trc = Math.round(price * 10_000) / 10_000;
  }
  if (body.tier !== undefined) {
    const tier = Number(body.tier);
    if (!GIFT_TIERS.includes(tier as (typeof GIFT_TIERS)[number])) return { ok: false, error: "tier must be 1, 2, 3 or 4" };
    patch.tier = tier;
  }
  if (body.animation_key !== undefined) {
    if (body.animation_key === null || body.animation_key === "") {
      patch.animation_key = null;
    } else if (typeof body.animation_key === "string" && (GIFT_ANIMATION_KEYS as readonly string[]).includes(body.animation_key)) {
      patch.animation_key = body.animation_key;
    } else {
      return { ok: false, error: "animation_key is not a known engine animation" };
    }
  }
  if (body.category !== undefined) {
    if (typeof body.category !== "string" || !(GIFT_CATEGORIES as readonly string[]).includes(body.category)) {
      return { ok: false, error: "category is not recognised" };
    }
    patch.category = body.category;
  }
  if (body.availability !== undefined) {
    if (!(GIFT_AVAILABILITY as readonly string[]).includes(body.availability as string)) {
      return { ok: false, error: "availability must be everywhere, dm, live or games" };
    }
    patch.availability = body.availability as GiftAvailability;
  }
  if (body.is_active !== undefined) {
    if (typeof body.is_active !== "boolean") return { ok: false, error: "is_active must be a boolean" };
    patch.is_active = body.is_active;
  }
  return { ok: true, patch };
}

/** Validates a full ordering: every id once, no extras. Returns slot numbers 10, 20, 30… */
export function buildReorderSlots(
  orderedIds: unknown,
  existingIds: readonly string[],
): { ok: true; slots: Array<{ id: string; sort_order: number }> } | { ok: false; error: string } {
  if (!Array.isArray(orderedIds) || orderedIds.some((id) => typeof id !== "string")) {
    return { ok: false, error: "orderedIds must be an array of ids" };
  }
  const ids = orderedIds as string[];
  const seen = new Set(ids);
  if (seen.size !== ids.length) return { ok: false, error: "orderedIds contains duplicates" };
  if (ids.length !== existingIds.length || existingIds.some((id) => !seen.has(id))) {
    return { ok: false, error: "orderedIds must list every gift exactly once" };
  }
  return { ok: true, slots: ids.map((id, index) => ({ id, sort_order: (index + 1) * 10 })) };
}

/** Whether a gift may be offered in the given gift context (`availability` is a picker-level rule). */
export function isGiftAvailableIn(availability: string | null | undefined, contextType: string | null | undefined): boolean {
  if (!availability || availability === "everywhere") return true;
  if (availability === "dm") return contextType === "dm";
  if (availability === "live") return contextType === "live" || contextType === "live_stage";
  if (availability === "games") return Boolean(contextType) && contextType !== "dm" && contextType !== "live" && contextType !== "profile";
  return true;
}
