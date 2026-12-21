/**
 * TRC Connections — domain types and store row shapes.
 * Identity is ALWAYS the existing TRC account id (public.profiles.id). Time columns named *At / *Until are epoch
 * milliseconds in code and timestamptz in Postgres.
 */

export type Pillar = "love" | "friends" | "nikah";
export const PILLARS: readonly Pillar[] = ["love", "friends", "nikah"] as const;
export type Gender = "man" | "woman" | "non_binary";
export type VisibilityMode = "discoverable" | "private_browsing" | "request_only" | "completely_hidden";
export type PhotoMode = "normal" | "face_blurred" | "silhouette";
export type ProfileStatus = "active" | "deactivated" | "suspended" | "deleted";
export type Priority = "must_have" | "important" | "flexible";

export interface ProfileAttributes {
  nationality?: string;
  educationLevel?: string;
  occupation?: string;
  industry?: string;
  maritalStatus?: string;
  childrenCount?: number;
  wantsChildren?: string;
  openToPartnerWithChildren?: string;
  heightCm?: number;
  complexion?: string;
  bodyBuild?: string;
  hairstyle?: string;
  tattoos?: string;
  piercings?: string;
  smoking?: string;
  drinking?: string;
  relocation?: string;
  longDistance?: string;
  preferredPartnerAgeMin?: number;
  preferredPartnerAgeMax?: number;
}

export interface NikahDetails {
  tradition?: string;
  practiceLevel?: string;
  prayerExpectation?: string;
  marriageTimeline?: string;
  familyInvolvement?: string;
  waliEnabled?: boolean;
}

// ---------------------------------------------------------------- store rows
export interface SettingsRow { id: string; config: Record<string, unknown>; version: number; updatedBy: string | null; updatedAt: number }

export interface ProfileRow {
  userId: string;
  displayName: string;
  gender: Gender;
  headline: string;
  bio: string;
  countryCode: string;
  stateRegion: string;
  city: string;
  locality: string;
  latCell: number | null;
  lngCell: number | null;
  enabledPillars: Pillar[];
  visLove: VisibilityMode;
  visFriends: VisibilityMode;
  visNikah: VisibilityMode;
  showDistance: boolean;
  photoMode: PhotoMode;
  romanticIntentions: string[];
  romanticInterestedIn: Gender[];
  friendshipCategories: string[];
  friendshipGenders: string[];
  interests: string[];
  languages: string[];
  attributes: ProfileAttributes;
  nikah: NikahDetails;
  allowIntroductions: boolean;
  allowReciprocalFit: boolean;
  introVideoMediaId: string | null;
  status: ProfileStatus;
  snoozedUntil: number | null;
  completionScore: number;
  profileVersion: string;
  activatedAt: number;
  lastActiveAt: number;
  deletedAt: number | null;
  createdAt: number;
  updatedAt: number;
}
export interface DobRow { userId: string; dateOfBirth: string; source: "self_declared" | "didit" | "manual"; lockedAt: number }
export interface SensitiveRow {
  userId: string; religion: string | null; denomination: string | null; ethnicity: string | null;
  discloseReligion: boolean; discloseEthnicity: boolean; updatedAt: number;
}
export interface ContactRow { userId: string; whatsappE164: string | null; updatedAt: number }
export interface GeoPlaceRow {
  id: string; parentId: string | null; kind: "country" | "region" | "city" | "locality";
  countryCode: string; name: string; lat: number | null; lng: number | null; isActive: boolean; createdAt: number;
}
export interface QuestionRow {
  id: string; category: string; pillars: Pillar[]; type: string; prompt: string; options: string[];
  minValue: number | null; maxValue: number | null; weight: number; dimension: Dimension;
  isDealbreakerCapable: boolean; isOptional: boolean; isActive: boolean; sortOrder: number; updatedAt: number;
}
export type Dimension = "values" | "lifestyle" | "faith" | "goals" | "other";
export interface AnswerRow { userId: string; questionId: string; value: unknown; isDealbreaker: boolean; updatedAt: number }
export interface MediaRow {
  id: string; ownerUserId: string; kind: "photo" | "video"; isIntro: boolean; originalKey: string;
  displayKey: string | null; blurredKey: string | null; silhouetteKey: string | null; posterKey: string | null;
  mimeType: string; sizeBytes: number; durationSeconds: number | null; isPrimary: boolean; isPrivateAlbum: boolean;
  sortOrder: number; moderationStatus: "pending" | "approved" | "rejected" | "removed"; moderationReason: string | null;
  moderatedBy: string | null; moderatedAt: number | null; createdAt: number;
}
export interface PhotoPermissionRow {
  id: string; ownerUserId: string; granteeUserId: string; scope: "single_image" | "selected_images" | "private_album";
  mediaIds: string[]; grantedAt: number; revokedAt: number | null;
}
export type VerificationStatus = "pending" | "verified" | "failed" | "rejected" | "expired" | "manual_review";
export type VerificationSourceContext = "connections" | "ajo" | "trader";
export interface VerificationRow {
  id: string; userId: string; provider: "didit" | "manual"; step: "identity_liveness" | "age"; status: VerificationStatus;
  providerSessionId: string | null; providerSessionUrl?: string | null; providerEventId: string | null;
  sourceContext?: VerificationSourceContext;
  verifiedAt: number | null; expiresAt: number | null;
  reviewerId: string | null; decisionReason: string | null; evidenceRef: string | null; createdAt: number; updatedAt: number;
}
export interface WebhookEventRow { eventId: string; provider: string; sessionId: string | null; receivedAt: number; outcome: string }
export interface SavedSearchRow { id: string; userId: string; name: string; pillar: Pillar; filters: Record<string, unknown>; createdAt: number }
export interface AuditRow {
  id: string; actorUserId: string | null; actorRole: string | null; action: string; subjectType: string | null;
  subjectId: string | null; detail: Record<string, unknown>; createdAt: number;
}
export interface ReactionRow { actorUserId: string; targetUserId: string; pillar: Pillar; kind: "like" | "pass"; createdAt: number }
export interface SavedProfileRow { userId: string; targetUserId: string; createdAt: number }
export interface ProfileViewRow { viewerUserId: string; targetUserId: string; viewedAt: number }
export type OriginType = "love_like" | "friends_like" | "nikah_like" | "request_accepted" | "introduction_accepted";
export interface MatchRow {
  id: string; userA: string; userB: string; pillar: Pillar; originType: OriginType; originRef: string | null;
  status: "active" | "unmatched"; threadId: string | null; createdAt: number; unmatchedAt: number | null; unmatchedBy: string | null;
}
export interface ChatWhatsappRow { matchId: string; ownerUserId: string; enabled: boolean; requestedAt: number | null; enabledAt: number | null; updatedAt: number }
export type ChatChallengeStatus = "proposed" | "accepted" | "declined" | "cancelled" | "expired" | "completed";
export interface ChatChallengeRow {
  id: string; matchId: string; challengerUserId: string; challengedUserId: string; gameType: string; mode: string;
  challengeId: string | null; challengeToken: string | null; dmMessageId: string | null; message: string;
  status: ChatChallengeStatus; createdAt: number; respondedAt: number | null; expiresAt: number;
}
export type RequestStatus = "draft" | "published" | "paused" | "expired" | "completed" | "cancelled";
export interface RequestRow {
  id: string; ownerUserId: string; title: string; description: string; category: string; pillar: Pillar;
  audience: "men" | "women" | "any"; ageMin: number | null; ageMax: number | null; countryCode: string; stateRegion: string;
  city: string; locality: string; radiusKm: number; durationDays: number; visibility: "all_eligible" | "verified_only" | "same_city_only";
  mediaPermission: "none" | "on_accept"; messageRequired: boolean; publicPreview?: boolean; status: RequestStatus; tier: "standard" | "premium" | "featured";
  promotedUntil: number | null; publishedAt: number | null; expiresAt: number | null; submissionCount: number; createdAt: number; updatedAt: number;
  eventPlace: string; eventWhen: "weekend" | "month" | "date" | null; eventAt: number | null;
}
export type InterestStatus = "pending" | "accepted" | "declined" | "saved_for_later" | "withdrawn" | "expired" | "blocked";
export interface InterestRow {
  id: string; requestId: string; submitterUserId: string; message: string; status: InterestStatus; matchId: string | null;
  reopenedByOwner: boolean; createdAt: number; reviewedAt: number | null; expiresAt: number;
}
export interface IntroductionRow {
  id: string; referrerUserId: string; context: Pillar; participantA: string; participantB: string; note: string;
  aStatus: "pending" | "accepted" | "declined"; bStatus: "pending" | "accepted" | "declined";
  status: "pending" | "connected" | "declined" | "expired" | "revoked"; matchId: string | null; createdAt: number; updatedAt: number; expiresAt: number;
}
export type WaliScope = "view_approved_profiles" | "review_nikah_requests" | "receive_match_milestones" | "participate_family_intro_thread";
export const WALI_SCOPES: readonly WaliScope[] = ["view_approved_profiles", "review_nikah_requests", "receive_match_milestones", "participate_family_intro_thread"] as const;
export interface WaliLinkRow {
  id: string; memberUserId: string; waliUserId: string | null; waliName: string; waliRelationship: string; inviteTokenHash: string;
  scopes: WaliScope[]; status: "pending" | "active" | "revoked" | "declined" | "expired"; createdAt: number; expiresAt: number;
  acceptedAt: number | null; revokedAt: number | null;
}
export interface WaliAuditRow { id: string; waliLinkId: string; actorUserId: string | null; action: string; summary: string; createdAt: number }
export interface ActivityRow {
  id: string; hostUserId: string; title: string; category: string; description: string; countryCode: string; stateRegion: string;
  city: string; locality: string; startsAt: number | null; audience: "men" | "women" | "any"; maxParticipants: number;
  publicPreview?: boolean; status: "open" | "full" | "cancelled" | "completed"; groupRef: string | null; createdAt: number;
}
export interface ActivityRsvpRow { activityId: string; userId: string; createdAt: number }
export interface ReportRow {
  id: string; reporterUserId: string; targetUserId: string | null;
  targetType: "profile" | "request" | "introduction" | "media" | "message" | "activity"; targetId: string; reason: string;
  details: string; status: "open" | "under_review" | "resolved" | "dismissed"; handledBy: string | null; resolution: string | null;
  createdAt: number; resolvedAt: number | null;
}
export interface RateEventRow { id: number; userId: string; action: string; createdAt: number }
export interface BlockRow { blockerUserId: string; blockedUserId: string; reason: string | null; createdAt: number }
export interface ProductRow {
  code: string; name: string; category: string; description: string; priceTrc: number; durationDays: number;
  entitlementKey: string; limits: Record<string, unknown>; maxPerDay: number; refundPolicy: "no_refund" | "full_before_use" | "pro_rata";
  displayPrices: Record<string, number>; isActive: boolean; updatedBy: string | null; updatedAt: number;
}
export interface EntitlementRow {
  id: string; userId: string; entitlementKey: string; productCode: string | null; purchaseId: string | null; startsAt: number;
  expiresAt: number; status: "active" | "refunded"; createdAt: number;
}
export interface PurchaseRow {
  id: string; userId: string; productCode: string; priceTrc: number; status: "pending" | "completed" | "failed" | "refunded";
  idempotencyKey: string; ledgerReference: string | null; ledgerTxnId: string | null; refundTxnId: string | null;
  entitlementId: string | null; failureReason: string | null; createdAt: number; completedAt: number | null; refundedAt: number | null;
}
export type WatchFrequency = "instant" | "daily" | "weekly" | "off";
export interface BlueprintRow {
  id: string; ownerUserId: string; name: string; pillar: Pillar; criteria: BlueprintCriteria; threshold: number;
  status: "active" | "paused" | "archived"; watchEnabled: boolean; watchFrequency: WatchFrequency; watchStatus: "active" | "paused";
  quietHoursStart: number | null; quietHoursEnd: number | null; keyCountry: string | null; keyGenders: string[]; version: number;
  lastEvaluatedAt: number | null; lastDigestAt: number | null; createdAt: number; updatedAt: number; deletedAt: number | null;
}
export type CandidateActionState = "new" | "viewed" | "saved" | "liked" | "dismissed" | "muted" | "interest_submitted";
export interface BlueprintCandidateRow {
  blueprintId: string; candidateUserId: string; actionState: CandidateActionState; qualified: boolean; fit: number;
  matchedCount: number; assessableCount: number; mustHavePassed: boolean; score: Record<string, unknown>;
  candidateVersion: string; firstQualifiedAt: number | null; lastQualifiedAt: number | null; lastNotifiedAt: number | null; updatedAt: number;
}
export type DeliveryStatus = "sent" | "queued_digest" | "suppressed_duplicate" | "suppressed_ineligible" | "failed";
export interface DeliveryRow {
  id: string; blueprintId: string; ownerUserId: string; candidateUserId: string;
  triggerReason: "new_member" | "profile_updated" | "verification_changed" | "visibility_changed" | "blueprint_changed" | "reconciliation";
  fitAtAlert: number; candidateVersion: string; channel: string; status: DeliveryStatus; attempts: number; lastError: string | null;
  qualifiedAt: number; sentAt: number | null; createdAt: number;
}
export type JobKind = "profile_event" | "blueprint_eval" | "reconcile" | "digest" | "expire";
export interface JobRow {
  id: string; kind: JobKind; dedupeKey: string; payload: Record<string, unknown>; status: "pending" | "running" | "done" | "failed" | "dead";
  attempts: number; maxAttempts: number; runAfter: number; lockedAt: number | null; lastError: string | null; createdAt: number; finishedAt: number | null;
}

// ---------------------------------------------------------------- blueprint criteria
export interface CriterionBase<T> { priority: Priority; value: T }
/** Criteria keys map 1:1 onto attributes extracted by engines/attributes.ts. */
export interface BlueprintCriteria {
  age?: { min: number; max: number; priority: Priority };
  genders?: { values: Gender[]; priority: Priority };
  subCategories?: { values: string[]; priority: Priority };
  languages?: { values: string[]; priority: Priority };
  nationality?: { values: string[]; priority: Priority };
  country?: { values: string[]; priority: Priority };
  stateRegion?: { values: string[]; priority: Priority };
  city?: { values: string[]; priority: Priority };
  locality?: { values: string[]; priority: Priority };
  radiusKm?: { value: number; priority: Priority };
  relocation?: { values: string[]; priority: Priority };
  longDistance?: { values: string[]; priority: Priority };
  religion?: { values: string[]; priority: Priority };
  denomination?: { values: string[]; priority: Priority };
  ethnicity?: { values: string[]; priority: Priority };
  educationLevel?: { values: string[]; priority: Priority };
  industry?: { values: string[]; priority: Priority };
  heightCm?: { min: number; max: number; priority: Priority };
  complexion?: { values: string[]; priority: Priority };
  bodyBuild?: { values: string[]; priority: Priority };
  hairstyle?: { values: string[]; priority: Priority };
  tattoos?: { values: string[]; priority: Priority };
  piercings?: { values: string[]; priority: Priority };
  maritalStatus?: { values: string[]; priority: Priority };
  wantsChildren?: { values: string[]; priority: Priority };
  openToPartnerWithChildren?: { values: string[]; priority: Priority };
  smoking?: { values: string[]; priority: Priority };
  drinking?: { values: string[]; priority: Priority };
  interests?: { values: string[]; priority: Priority };
  verifiedOnly?: { value: boolean; priority: Priority };
  nikahPracticeLevel?: { values: string[]; priority: Priority };
  nikahMarriageTimeline?: { values: string[]; priority: Priority };
  waliPreferred?: { value: boolean; priority: Priority };
}
export type CriterionKey = keyof BlueprintCriteria;

// ---------------------------------------------------------------- viewer/candidate context
/** Everything the pure engines need to know about a member (assembled server-side from several tables). */
export interface MemberFacts {
  profile: ProfileRow;
  age: number;
  religion: string | null;
  denomination: string | null;
  ethnicity: string | null;
  discloseReligion: boolean;
  discloseEthnicity: boolean;
  verified: boolean;
  answers: Record<string, { value: unknown; isDealbreaker: boolean }>;
  role: string;
}

export interface Dimensional {
  dimension: Dimension;
  label: string;
  scorePercent: number | null;
  compared: number;
}

export interface CompatibilityExplanation {
  pillar: Pillar;
  scorePercent: number | null;
  comparedQuestions: number;
  sharedAnswers: number;
  confidence: "none" | "low" | "moderate" | "high";
  dimensions: Dimensional[];
  highlights: string[];
  watchouts: string[];
  disclaimer: string;
}

export const COMPAT_DISCLAIMER =
  "Rule-based preference summary from answers both members chose to share. It is not a scientifically validated compatibility score.";
export const BLUEPRINT_DISCLAIMER =
  "Blueprint Fit is a transparent preference match against what members chose to disclose. It is not a scientifically validated relationship compatibility score and does not predict mutual interest.";

export type CriterionOutcome = "matched" | "not_matched" | "undisclosed" | "not_applicable";
export interface CriterionEvaluation { key: CriterionKey; label: string; priority: Priority; outcome: CriterionOutcome }
export interface BlueprintScore {
  fit: number;
  matchedCount: number;
  assessableCount: number;
  mustHavePassed: boolean;
  failedMustHave: string[];
  undisclosed: string[];
  meetsThreshold: boolean;
  breakdown: CriterionEvaluation[];
  explanation: string;
  disclaimer: string;
}

export interface ConnectionsConfig {
  blueprint: {
    enabled: boolean;
    importantWeight: number;
    flexibleWeight: number;
    mustHaveWeight: number;
    defaultThreshold: number;
    minThreshold: number;
    maxThreshold: number;
    freeMaxBlueprints: number;
    premiumMaxBlueprints: number;
    freeWatch: boolean;
    freeRecommendationLimit: number;
    premiumRecommendationLimit: number;
    reconcileHours: number;
    notifyCooldownHours: number;
  };
  categories: { relationship: Category[]; friendship: Category[]; request: Category[] };
  religions: string[];
  ethnicities: string[];
}
export interface Category { id: string; label: string; adultOnly?: boolean; pillar?: Pillar; active: boolean }
