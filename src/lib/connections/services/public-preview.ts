/**
 * Safe Public Discovery Preview Service for TRC Connections.
 *
 * Strictly distinguishes READ-ONLY PRODUCT DISCOVERY from ACCOUNT-BASED PARTICIPATION.
 *
 * Privacy invariants (enforced server-side):
 *  - NEVER exposes private member profiles, member photos, private album media,
 *    inbox data, matches, likes, saved lists, exact locations, romantic compatibility,
 *    private contact info, Wali records, sensitive attributes, or raw DOBs.
 *  - Only returns live Events / Requests / Activities where the host EXPLICITLY opted
 *    into `public_preview = true` AND the listing is non-adult, `audience = 'any'`,
 *    `visibility = 'all_eligible'`, active, non-expired, and owned by an active account —
 *    projected with ZERO owner identity fields.
 *  - Demonstration UI cards are ALWAYS flagged `isSample: true` with an explicit
 *    "Sample Preview — Not a real member" label.
 */

import { DEFAULT_CONFIG } from "../config";
import { GEO_SEED } from "../data/geo";
import { isEventCategory } from "./requests";
import type { ConnectionsStore } from "../store";

export type ConnectionsPublicSectionKey =
  | "love"
  | "friends"
  | "requests"
  | "events"
  | "nikah"
  | "introductions"
  | "blueprint";

export interface PublicListingPreview {
  id: string;
  kind: "event" | "request" | "activity";
  title: string;
  category: string;
  categoryLabel: string;
  city: string;
  countryCode: string;
  eventPlace: string | null;
  eventWhen: string | null;
  eventAt: number | null;
  startsAt: number | null;
  maxParticipants: number | null;
  responseCount: number;
  isSample: false;
}

export interface SamplePreviewCard {
  id: string;
  section: ConnectionsPublicSectionKey;
  title: string;
  subtitle: string;
  city: string;
  badges: readonly string[];
  summary: string;
  sampleLabel: "Sample Preview — Not a real member";
  isSample: true;
}

export interface ConnectionsPublicPreviewPayload {
  enabled: boolean;
  stats: {
    publicEventsCount: number;
    publicRequestsCount: number;
    publicActivitiesCount: number;
    supportedCitiesCount: number;
  };
  livePublicEvents: PublicListingPreview[];
  livePublicRequests: PublicListingPreview[];
  livePublicActivities: PublicListingPreview[];
  sampleCards: Record<ConnectionsPublicSectionKey, readonly SamplePreviewCard[]>;
  categories: {
    events: Array<{ id: string; label: string }>;
    safeRequests: Array<{ id: string; label: string }>;
    friendship: Array<{ id: string; label: string }>;
  };
}

const ADULT_ONLY_REQUEST_CATEGORIES = new Set(
  DEFAULT_CONFIG.categories.request.filter((c) => c.adultOnly).map((c) => c.id),
);

const REQUEST_LABEL_BY_ID = new Map(
  DEFAULT_CONFIG.categories.request.map((c) => [c.id, c.label]),
);

const FRIENDSHIP_LABEL_BY_ID = new Map(
  DEFAULT_CONFIG.categories.friendship.map((c) => [c.id, c.label]),
);

const SAMPLE_LABEL = "Sample Preview — Not a real member" as const;

export const CONNECTIONS_SAMPLE_CARDS: Record<
  ConnectionsPublicSectionKey,
  readonly SamplePreviewCard[]
> = {
  love: [
    {
      id: "sample-love-1",
      section: "love",
      title: "Sample Member Card · Intentional Dating",
      subtitle: "Verified adult layout · City-level location only",
      city: "Lagos, Nigeria",
      badges: ["Private Browsing Supported", "Server-Side Face Blur", "Text-Only Chat"],
      summary:
        "Preview how adult relationship cards display intentions, shared interests, and optional compatibility indicators once you sign in and confirm 18+ eligibility.",
      sampleLabel: SAMPLE_LABEL,
      isSample: true,
    },
    {
      id: "sample-love-2",
      section: "love",
      title: "Sample Member Card · Diaspora Connection",
      subtitle: "Consent-first visibility · Mutual match required to message",
      city: "London, UK",
      badges: ["Verified Badge Eligible", "Mutual Consent", "Zero Unsolicited Media"],
      summary:
        "New Love sections start in Private Browsing by default so nobody sees your card until you choose to be discoverable.",
      sampleLabel: SAMPLE_LABEL,
      isSample: true,
    },
  ],
  friends: [
    {
      id: "sample-friends-1",
      section: "friends",
      title: "Sample Activity · Saturday Island Coffee & Tech Walk",
      subtitle: "Friends RSVP group · Host approval & max seat cap",
      city: "Victoria Island, Lagos",
      badges: ["Friends Pillar", "City-Level Only", "RSVP Cap: 8"],
      summary:
        "See how Friends connects members around shared hobbies, faith communities, career networking, and weekend city meetups.",
      sampleLabel: SAMPLE_LABEL,
      isSample: true,
    },
    {
      id: "sample-friends-2",
      section: "friends",
      title: "Sample Friend Card · New in Town Circle",
      subtitle: "Platonic discovery separated from Love & Nikah",
      city: "Abuja, Nigeria",
      badges: ["Platonic Only", "Independent Visibility", "Shared Interests"],
      summary:
        "Keep your Friends visibility completely separate from Love or Nikah while joining local activity circles.",
      sampleLabel: SAMPLE_LABEL,
      isSample: true,
    },
  ],
  requests: [
    {
      id: "sample-req-1",
      section: "requests",
      title: "Sample Request · Looking for a Weekend Study & Accountability Partner",
      subtitle: "Clear intention · Optional message prompt · Expiry window",
      city: "Yaba, Lagos",
      badges: ["Structured Request", "Owner Approves Responses", "14-Day Expiry"],
      summary:
        "Post a clear Connection Request describing who you hope to meet. Interested members send a short intro; chat opens only when you accept.",
      sampleLabel: SAMPLE_LABEL,
      isSample: true,
    },
    {
      id: "sample-req-2",
      section: "requests",
      title: "Sample Request · Travel Buddy for December Lagos Homecoming",
      subtitle: "Public opt-in supported for safe general requests",
      city: "Lagos / London",
      badges: ["Public Preview Opt-In", "Zero Private Details Shown"],
      summary:
        "Requests can stay members-only or opt into public discovery previews with your name and profile details kept private.",
      sampleLabel: SAMPLE_LABEL,
      isSample: true,
    },
  ],
  events: [
    {
      id: "sample-evt-1",
      section: "events",
      title: "Sample Event · Friday Rooftop Afrobeats & Games Night",
      subtitle: "Public event layout · Area & date window shown",
      city: "Lekki, Lagos",
      badges: ["Weekend Hangout", "Host Approves RSVPs", "Opt-In Public Listing"],
      summary:
        "Browse community events hosts have explicitly chosen to showcase publicly. Sign in and confirm 18+ eligibility to RSVP or message a host.",
      sampleLabel: SAMPLE_LABEL,
      isSample: true,
    },
    {
      id: "sample-evt-2",
      section: "events",
      title: "Sample Event · Sunday Owambe & Brunch Meetup",
      subtitle: "Structured event card · Spots & response counter",
      city: "Ikeja, Lagos",
      badges: ["Community Meetup", "No Exact Address Exposed Publicly"],
      summary:
        "Exact venue details and attendee identities remain protected inside TRC until a host approves your participation.",
      sampleLabel: SAMPLE_LABEL,
      isSample: true,
    },
  ],
  nikah: [
    {
      id: "sample-nikah-1",
      section: "nikah",
      title: "Sample Nikah Tour · Marriage-Minded Profiles with Optional Wali Oversight",
      subtitle: "Private marriage profiles never appear to guests",
      city: "Nigeria & Diaspora",
      badges: ["Optional Wali View & Advise", "Audit Trail", "Face-Blur Ready"],
      summary:
        "Members can invite a trusted Wali (guardian) with scoped permissions to view approved profiles, review Nikah requests, and offer advice — while private DMs remain protected.",
      sampleLabel: SAMPLE_LABEL,
      isSample: true,
    },
  ],
  introductions: [
    {
      id: "sample-intro-1",
      section: "introductions",
      title: "Sample Introduction Flow · Double-Consent Warm Matchmaking",
      subtitle: "Step 1: Mutual friend suggests → Step 2: Both accept → Step 3: Private chat opens",
      city: "Across TRC",
      badges: ["Double Opt-In", "30-Day Cooldown", "Zero Forced Matches"],
      summary:
        "Introduce two people you already know on TRC. Neither person is connected unless both independently review and accept the introduction.",
      sampleLabel: SAMPLE_LABEL,
      isSample: true,
    },
  ],
  blueprint: [
    {
      id: "sample-bp-1",
      section: "blueprint",
      title: "Sample Blueprint · Custom Compatibility & Match Alerts",
      subtitle: "Set must-haves, dealbreakers, city preferences & fit threshold (e.g., 75%+)",
      city: "Private Member Tool",
      badges: ["Dealbreaker Filtering", "Optional Watch Alerts", "Private Criteria"],
      summary:
        "Describe your ideal match criteria once in Blueprint. TRC evaluates eligible, active members privately and notifies you when strong fits appear.",
      sampleLabel: SAMPLE_LABEL,
      isSample: true,
    },
  ],
};

function countSupportedCities(): number {
  let count = 0;
  for (const country of GEO_SEED) {
    for (const region of country.regions) {
      count += region.cities?.length ?? 0;
    }
  }
  return count;
}

/**
 * Pure, testable builder for the public Connections preview payload.
 * Filters strictly to explicitly opted-in (`publicPreview === true`), active,
 * non-expired, non-adult records owned by active profiles, stripping ALL owner PII.
 */
export async function buildPublicConnectionsPreview(
  store: ConnectionsStore | null,
  opts: { enabled: boolean; now?: number },
): Promise<ConnectionsPublicPreviewPayload> {
  const now = opts.now ?? Date.now();
  const baseCategories = {
    events: DEFAULT_CONFIG.categories.request
      .filter((c) => c.active && isEventCategory(c.id))
      .map((c) => ({ id: c.id, label: c.label })),
    safeRequests: DEFAULT_CONFIG.categories.request
      .filter((c) => c.active && !isEventCategory(c.id) && !c.adultOnly)
      .map((c) => ({ id: c.id, label: c.label })),
    friendship: DEFAULT_CONFIG.categories.friendship
      .filter((c) => c.active)
      .map((c) => ({ id: c.id, label: c.label })),
  };

  if (!opts.enabled || !store) {
    return {
      enabled: opts.enabled,
      stats: {
        publicEventsCount: 0,
        publicRequestsCount: 0,
        publicActivitiesCount: 0,
        supportedCitiesCount: countSupportedCities(),
      },
      livePublicEvents: [],
      livePublicRequests: [],
      livePublicActivities: [],
      sampleCards: CONNECTIONS_SAMPLE_CARDS,
      categories: baseCategories,
    };
  }

  let publicReqs: Awaited<ReturnType<ConnectionsStore["select"]>> = [];
  let publicActs: Awaited<ReturnType<ConnectionsStore["select"]>> = [];

  try {
    [publicReqs, publicActs] = await Promise.all([
      store.select(
        "requests",
        { status: "published", publicPreview: true, visibility: "all_eligible", audience: "any" },
        { order: ["publishedAt", "desc"], limit: 30 },
      ),
      store.select(
        "activities",
        { status: { in: ["open", "full"] }, publicPreview: true, audience: "any" },
        { order: ["createdAt", "desc"], limit: 20 },
      ),
    ]);
  } catch {
    // Graceful fallback if migration 20261381 column isn't on an older dev DB yet
    publicReqs = [];
    publicActs = [];
  }

  const reqRows = publicReqs as unknown as Array<{
    id: string;
    ownerUserId: string;
    title: string;
    category: string;
    city: string;
    countryCode: string;
    eventPlace: string;
    eventWhen: string | null;
    eventAt: number | null;
    expiresAt: number | null;
    submissionCount: number;
    publicPreview?: boolean;
    visibility: string;
    audience: string;
  }>;
  const actRows = publicActs as unknown as Array<{
    id: string;
    hostUserId: string;
    title: string;
    category: string;
    city: string;
    countryCode: string;
    startsAt: number | null;
    maxParticipants: number;
    publicPreview?: boolean;
    audience: string;
  }>;

  const ownerIds = [...new Set([...reqRows.map((r) => r.ownerUserId), ...actRows.map((a) => a.hostUserId)])];
  const activeOwners = new Set<string>();
  if (ownerIds.length > 0) {
    const ownerProfiles = await store.select("profiles", { userId: { in: ownerIds }, status: "active" });
    for (const p of ownerProfiles) {
      activeOwners.add(p.userId);
    }
  }

  const livePublicEvents: PublicListingPreview[] = [];
  const livePublicRequests: PublicListingPreview[] = [];

  for (const r of reqRows) {
    if (!r.publicPreview) continue;
    if (r.visibility !== "all_eligible" || r.audience !== "any") continue;
    if (ADULT_ONLY_REQUEST_CATEGORIES.has(r.category)) continue;
    if (r.expiresAt != null && r.expiresAt <= now) continue;
    if (!activeOwners.has(r.ownerUserId)) continue;

    const item: PublicListingPreview = {
      id: r.id,
      kind: isEventCategory(r.category) ? "event" : "request",
      title: r.title,
      category: r.category,
      categoryLabel: REQUEST_LABEL_BY_ID.get(r.category) ?? r.category,
      city: r.city || "Nigeria",
      countryCode: r.countryCode || "NG",
      eventPlace: isEventCategory(r.category) ? (r.eventPlace || null) : null,
      eventWhen: isEventCategory(r.category) ? r.eventWhen : null,
      eventAt: isEventCategory(r.category) ? r.eventAt : null,
      startsAt: null,
      maxParticipants: null,
      responseCount: Math.max(0, Number(r.submissionCount ?? 0)),
      isSample: false,
    };

    if (item.kind === "event") {
      if (livePublicEvents.length < 12) livePublicEvents.push(item);
    } else {
      if (livePublicRequests.length < 12) livePublicRequests.push(item);
    }
  }

  const livePublicActivities: PublicListingPreview[] = [];
  for (const a of actRows) {
    if (!a.publicPreview || a.audience !== "any") continue;
    if (a.startsAt != null && a.startsAt <= now) continue;
    if (!activeOwners.has(a.hostUserId)) continue;
    const rsvpCount = await store.count("activityRsvps", { activityId: a.id });
    livePublicActivities.push({
      id: a.id,
      kind: "activity",
      title: a.title,
      category: a.category,
      categoryLabel: FRIENDSHIP_LABEL_BY_ID.get(a.category) ?? a.category,
      city: a.city || "Nigeria",
      countryCode: a.countryCode || "NG",
      eventPlace: null,
      eventWhen: null,
      eventAt: null,
      startsAt: a.startsAt,
      maxParticipants: a.maxParticipants,
      responseCount: rsvpCount,
      isSample: false,
    });
    if (livePublicActivities.length >= 12) break;
  }

  return {
    enabled: true,
    stats: {
      publicEventsCount: livePublicEvents.length,
      publicRequestsCount: livePublicRequests.length,
      publicActivitiesCount: livePublicActivities.length,
      supportedCitiesCount: countSupportedCities(),
    },
    livePublicEvents,
    livePublicRequests,
    livePublicActivities,
    sampleCards: CONNECTIONS_SAMPLE_CARDS,
    categories: baseCategories,
  };
}
