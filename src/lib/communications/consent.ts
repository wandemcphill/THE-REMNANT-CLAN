export const COMM_CATEGORIES = [
  "competition_raffle",
  "live_alerts",
  "sponsor_marketing",
] as const;

export const COMM_CHANNELS = ["in_app", "push", "whatsapp", "sms", "email"] as const;

export type CommCategory = (typeof COMM_CATEGORIES)[number];
export type CommChannel = (typeof COMM_CHANNELS)[number];

export type Preference = {
  category: CommCategory;
  channel: CommChannel;
  optedIn: boolean;
};

export function defaultOptIn(): false {
  return false;
}

export function hasConsent(
  preferences: Preference[],
  category: CommCategory,
  channel: CommChannel
): boolean {
  return preferences.some(
    (pref) => pref.category === category && pref.channel === channel && pref.optedIn
  );
}

export function contactEligible(input: {
  channel: CommChannel;
  email?: string | null;
  phoneE164?: string | null;
  phoneVerifiedAt?: string | null;
}): boolean {
  if (input.channel === "email") return Boolean(input.email);
  if (input.channel === "whatsapp" || input.channel === "sms") {
    return Boolean(input.phoneE164 && input.phoneVerifiedAt);
  }
  return true;
}

/** Consent for one category never authorises a different category. */
export function mayDispatch(
  preferences: Preference[],
  category: CommCategory,
  channel: CommChannel,
  contact: {
    email?: string | null;
    phoneE164?: string | null;
    phoneVerifiedAt?: string | null;
  }
): boolean {
  return (
    hasConsent(preferences, category, channel) &&
    contactEligible({ channel, ...contact })
  );
}
