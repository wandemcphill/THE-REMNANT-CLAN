/**
 * The ONLY place a member profile is turned into something another member may see. Everything private (DOB, exact
 * location, WhatsApp, undisclosed sensitive attributes, partner-age preferences, dealbreaker answers) is simply not
 * copied; there is no "hide it in the UI" path.
 */
import { approximateDistanceLabel, cellDistanceKm } from "../engines/age-geo";
import type { CompatibilityExplanation, MemberFacts, Pillar } from "../types";
import type { MediaView } from "./media";

export interface ProfileCard {
  userId: string;
  displayName: string;
  age: number;
  gender: string;
  headline: string;
  bio: string;
  location: string;
  distance: string | null;
  verified: boolean;
  pillars: Pillar[];
  intentions: string[];
  interests: string[];
  languages: string[];
  attributes: Record<string, unknown>;
  religion: string | null;
  denomination: string | null;
  ethnicity: string | null;
  nikah: Record<string, unknown> | null;
  media: MediaView[];
  introVideo: MediaView | null;
  completionScore: number;
  labels: Array<"featured" | "boosted">;
  compat: { scorePercent: number | null; confidence: CompatibilityExplanation["confidence"] } | null;
  ajoTrust?: {
    completedCleanCycles: number;
    greenAjoStars: number;
    trustScore: number;
    activeRedDefaults: number;
  } | null;
}

const PUBLIC_ATTRS = [
  "nationality", "educationLevel", "occupation", "industry", "maritalStatus", "childrenCount", "wantsChildren",
  "openToPartnerWithChildren", "heightCm", "complexion", "bodyBuild", "hairstyle", "tattoos", "piercings", "smoking",
  "drinking", "relocation", "longDistance",
] as const;

export function projectCard(
  viewer: MemberFacts | null,
  cand: MemberFacts,
  pillar: Pillar,
  media: MediaView[],
  extra: {
    labels?: ProfileCard["labels"];
    compat?: CompatibilityExplanation | null;
    ajoTrust?: ProfileCard["ajoTrust"];
  } = {},
): ProfileCard {
  const p = cand.profile;
  const attrs = p.attributes as Record<string, unknown>;
  const distKm = viewer ? cellDistanceKm(viewer.profile, p) : null;
  const intro = media.find((m) => m.isIntro) ?? null;
  return {
    userId: p.userId,
    displayName: p.displayName,
    age: cand.age,
    gender: p.gender,
    headline: p.headline,
    bio: p.bio,
    // City-level only; the neighbourhood and any coordinates are never returned.
    location: [p.city, p.stateRegion, p.countryCode].filter(Boolean).join(", "),
    distance: viewer && viewer.profile.userId !== p.userId ? approximateDistanceLabel(distKm, p.showDistance) : null,
    verified: cand.verified,
    pillars: p.enabledPillars,
    intentions: pillar === "friends" ? p.friendshipCategories : pillar === "nikah" ? ["nikah"] : p.romanticIntentions,
    interests: p.interests,
    languages: p.languages,
    attributes: Object.fromEntries(PUBLIC_ATTRS.filter((k) => attrs[k] !== undefined && attrs[k] !== "").map((k) => [k, attrs[k]])),
    // Sensitive attributes leave the server ONLY when the member explicitly consented to disclose them.
    religion: cand.discloseReligion ? cand.religion : null,
    denomination: cand.discloseReligion ? cand.denomination : null,
    ethnicity: cand.discloseEthnicity ? cand.ethnicity : null,
    nikah: pillar === "nikah" && p.enabledPillars.includes("nikah") ? ({ ...p.nikah } as Record<string, unknown>) : null,
    media: media.filter((m) => !m.isIntro),
    introVideo: intro,
    completionScore: p.completionScore,
    labels: extra.labels ?? [],
    compat: extra.compat ? { scorePercent: extra.compat.scorePercent, confidence: extra.compat.confidence } : null,
    ajoTrust: extra.ajoTrust ?? null,
  };
}
