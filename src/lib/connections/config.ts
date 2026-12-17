import type { Category, ConnectionsConfig } from "./types";

const cat = (id: string, label: string, extra: Partial<Category> = {}): Category => ({ id, label, active: true, ...extra });

export const DEFAULT_CONFIG: ConnectionsConfig = {
  blueprint: {
    enabled: true,
    importantWeight: 20,
    flexibleWeight: 10,
    mustHaveWeight: 30,
    defaultThreshold: 70,
    minThreshold: 50,
    maxThreshold: 100,
    freeMaxBlueprints: 1,
    premiumMaxBlueprints: 5,
    freeWatch: false,
    freeRecommendationLimit: 5,
    premiumRecommendationLimit: 50,
    reconcileHours: 24,
    notifyCooldownHours: 24,
  },
  categories: {
    relationship: [
      cat("marriage", "Marriage", { pillar: "love" }),
      cat("serious", "Serious relationship", { pillar: "love" }),
      cat("dating", "Dating", { pillar: "love" }),
      cat("casual_dating", "Casual dating", { pillar: "love", adultOnly: true }),
      cat("short_term", "Short-term connection", { pillar: "love", adultOnly: true }),
      cat("fwb", "Friends with benefits", { pillar: "love", adultOnly: true }),
      cat("swinging", "Swinging / other permitted adult intentions", { pillar: "love", adultOnly: true }),
      cat("undecided", "Undecided", { pillar: "love" }),
    ],
    friendship: [
      cat("male_friends", "Male friends", { pillar: "friends" }),
      cat("female_friends", "Female friends", { pillar: "friends" }),
      cat("football", "Football buddies", { pillar: "friends" }),
      cat("ladies_night", "Ladies' nights", { pillar: "friends" }),
      cat("gym", "Gym companions", { pillar: "friends" }),
      cat("track_field", "Track and field partners", { pillar: "friends" }),
      cat("arcade", "Arcade companions", { pillar: "friends" }),
      cat("beach", "Beach companions", { pillar: "friends" }),
      cat("dancing", "Dancing partners", { pillar: "friends" }),
      cat("rave", "Rave companions", { pillar: "friends" }),
      cat("restaurant", "Restaurant buddies", { pillar: "friends" }),
      cat("travel", "Travel companions", { pillar: "friends" }),
      cat("gaming", "Gaming friends", { pillar: "friends" }),
      cat("video_games", "Video game friends", { pillar: "friends" }),
      cat("clubbing", "Clubbing companions", { pillar: "friends" }),
      cat("call_buddies", "Call buddies", { pillar: "friends" }),
      cat("pen_pals", "Pen pals", { pillar: "friends" }),
      cat("study", "Study partners", { pillar: "friends" }),
      cat("church", "Church buddies", { pillar: "friends" }),
      cat("mosque", "Mosque companions", { pillar: "friends" }),
      cat("bible_study", "Bible study companions", { pillar: "friends" }),
      cat("social", "Social activities", { pillar: "friends" }),
      cat("new_city", "New-city friends", { pillar: "friends" }),
    ],
    request: [
      cat("req_marriage", "Marriage", { pillar: "love" }),
      cat("req_serious", "Serious relationship", { pillar: "love" }),
      cat("req_dating", "Dating", { pillar: "love" }),
      cat("req_casual", "Casual relationship", { pillar: "love", adultOnly: true }),
      cat("req_fwb", "Friends with benefits", { pillar: "love", adultOnly: true }),
      cat("req_swinging", "Swinging", { pillar: "love", adultOnly: true }),
      cat("req_nikah", "Nikah", { pillar: "nikah" }),
      cat("req_friendship", "Friendship", { pillar: "friends" }),
      cat("req_male_friend", "Male friendship", { pillar: "friends" }),
      cat("req_female_friend", "Female friendship", { pillar: "friends" }),
      cat("req_hangout", "Hangout companions", { pillar: "friends" }),
      cat("req_church", "Church buddies", { pillar: "friends" }),
      cat("req_mosque", "Mosque companions", { pillar: "friends" }),
      cat("req_football", "Football buddies", { pillar: "friends" }),
      cat("req_pen_pal", "Pen pals", { pillar: "friends" }),
      cat("req_call", "Call buddies", { pillar: "friends" }),
      cat("req_travel", "Travel buddies", { pillar: "friends" }),
      cat("req_gym", "Gym partners", { pillar: "friends" }),
      cat("req_track_field", "Track and field partners", { pillar: "friends" }),
      cat("req_arcade", "Arcade companions", { pillar: "friends" }),
      cat("req_beach", "Beach companions", { pillar: "friends" }),
      cat("req_dancing", "Dancing partners", { pillar: "friends" }),
      cat("req_rave", "Rave companions", { pillar: "friends" }),
      cat("req_gaming", "Gaming partners", { pillar: "friends" }),
      cat("req_video_games", "Video game partners", { pillar: "friends" }),
      cat("req_event_hangout", "Hangout", { pillar: "friends" }),
      cat("req_event_party", "Party", { pillar: "friends" }),
      cat("req_event_rave", "Rave", { pillar: "friends" }),
      cat("req_event_club", "Club", { pillar: "friends" }),
      cat("req_event_travel", "Travel and holidays", { pillar: "friends" }),
    ],
  },
  religions: ["Christianity", "Islam", "Traditional", "Hinduism", "Buddhism", "Judaism", "Other", "No religion"],
  ethnicities: ["Yoruba", "Igbo", "Hausa", "Fulani", "Edo", "Ijaw", "Efik", "Ibibio", "Tiv", "Other Nigerian", "Other African", "Caribbean", "Other"],
};

/** Keeps a stored category list, then appends any default category id that is not already in it. */
function withNewCategories(stored: Category[] | undefined, defaults: Category[]): Category[] {
  if (!stored) return defaults;
  const ids = new Set(stored.map((c) => c.id));
  const added = defaults.filter((c) => !ids.has(c.id));
  return added.length ? [...stored, ...added] : stored;
}

/** Deep-merges admin overrides stored in connections_settings.config over the defaults. */
export function resolveConfig(stored: Record<string, unknown> | null | undefined): ConnectionsConfig {
  const s = (stored ?? {}) as Partial<ConnectionsConfig>;
  return {
    blueprint: { ...DEFAULT_CONFIG.blueprint, ...(s.blueprint ?? {}) },
    categories: {
      relationship: withNewCategories(s.categories?.relationship, DEFAULT_CONFIG.categories.relationship),
      friendship: withNewCategories(s.categories?.friendship, DEFAULT_CONFIG.categories.friendship),
      request: withNewCategories(s.categories?.request, DEFAULT_CONFIG.categories.request),
    },
    religions: s.religions ?? DEFAULT_CONFIG.religions,
    ethnicities: s.ethnicities ?? DEFAULT_CONFIG.ethnicities,
  };
}
