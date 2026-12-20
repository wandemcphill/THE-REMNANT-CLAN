/**
 * TRC Connections runtime flags. Everything stays OFF until the owner flips TRC_CONNECTIONS_ENABLED=1.
 * Real money (TRC Coin) products additionally need TRC_CONNECTIONS_PURCHASES=1 after finance sign-off.
 */
export const connectionsEnabledEnv = () => process.env.TRC_CONNECTIONS_ENABLED === "1";
export const connectionsPurchasesEnv = () => process.env.TRC_CONNECTIONS_PURCHASES === "1";
/** Didit (identity + liveness). All three are required before real sessions can be created. */
export const diditConfig = () => ({
  apiKey: process.env.DIDIT_API_KEY?.trim() || "",
  webhookSecret: process.env.DIDIT_WEBHOOK_SECRET?.trim() || "",
  previousWebhookSecret: process.env.DIDIT_WEBHOOK_SECRET_PREVIOUS?.trim() || "",
  workflowId: process.env.DIDIT_WORKFLOW_ID?.trim() || "",
  baseUrl: (process.env.DIDIT_BASE_URL?.trim() || "https://verification.didit.me").replace(/\/+$/, ""),
});
export const diditConfigured = () => {
  const c = diditConfig();
  return Boolean(c.apiKey && c.webhookSecret && c.workflowId);
};

/** Private Supabase Storage bucket holding ORIGINAL Connections media. Never public. */
export const CONNECTIONS_MEDIA_BUCKET = process.env.TRC_CONNECTIONS_MEDIA_BUCKET?.trim() || "connections-private";

/** Hard product limits (also enforced by the database where noted). */
export const LIMITS = {
  maxPhotos: 10,
  maxVideos: 3,
  maxVideoSeconds: 60,
  maxIntroVideoSeconds: 30,
  maxPhotoBytes: 10 * 1024 * 1024,
  maxVideoBytes: 80 * 1024 * 1024,
  minAge: 18,
  maxAge: 99,
  signedUrlTtlSeconds: 120,
  interestsPerDay: 20,
  likesPerDayFree: 50,
  introductionsPerDay: 5,
  introPairCooldownDays: 30,
  requestsActiveFree: 2,
  requestsActivePremium: 6,
  eventsActiveFree: 1,
  eventsActivePass: 3,
  eventsActivePremium: 4,
  challengesPerHour: 6,
  pageSizeDefault: 20,
  pageSizeMax: 50,
} as const;

export class ConnectionsError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ConnectionsError";
    this.status = status;
    this.code = code;
  }
}
export const fail = (status: number, code: string, message: string): never => {
  throw new ConnectionsError(status, code, message);
};
