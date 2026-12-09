export const PRODUCTION_SITE_URL = "https://theremnantclan.com";
export const DEVELOPMENT_SITE_URL = "http://localhost:3000";

/**
 * Canonical public origin for metadata, robots and sitemap output.
 * NEXT_PUBLIC_APP_URL wins when it is a valid http(s) URL. Otherwise production
 * uses the real domain, so crawlers never receive localhost URLs from a deploy
 * that forgot the variable.
 */
export function getSiteUrl(
  env: { NODE_ENV?: string; NEXT_PUBLIC_APP_URL?: string } = process.env,
): string {
  const configured = env.NEXT_PUBLIC_APP_URL?.trim().replace(/\/+$/, "");
  if (configured) {
    try {
      const parsed = new URL(configured);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") {
        return parsed.origin;
      }
    } catch {
      // fall through to the default below
    }
  }
  return env.NODE_ENV === "production" ? PRODUCTION_SITE_URL : DEVELOPMENT_SITE_URL;
}

export type SeoRoute = {
  path: string;
  changeFrequency: "daily" | "weekly" | "monthly";
  priority: number;
};

/**
 * Logged-out public pages only. Every entry must render without a session.
 * Dynamic routes (/profile/[username], /verify/[serial], /sponsors/[slug],
 * /affiliates/[slug]) are excluded until they can be enumerated from data.
 */
export const PUBLIC_SEO_ROUTES: readonly SeoRoute[] = [
  { path: "/", changeFrequency: "daily", priority: 1 },
  { path: "/live", changeFrequency: "daily", priority: 0.9 },
  { path: "/battles", changeFrequency: "daily", priority: 0.9 },
  { path: "/directory", changeFrequency: "weekly", priority: 0.8 },
  { path: "/gifters", changeFrequency: "weekly", priority: 0.7 },
  { path: "/partners", changeFrequency: "weekly", priority: 0.7 },
  { path: "/affiliates", changeFrequency: "weekly", priority: 0.7 },
  { path: "/subscribers", changeFrequency: "weekly", priority: 0.6 },
  { path: "/trailers", changeFrequency: "weekly", priority: 0.6 },
  { path: "/birthdays", changeFrequency: "weekly", priority: 0.5 },
  { path: "/advertise", changeFrequency: "monthly", priority: 0.5 },
  { path: "/download", changeFrequency: "monthly", priority: 0.5 },
  { path: "/tutorials", changeFrequency: "monthly", priority: 0.4 },
  { path: "/recap", changeFrequency: "weekly", priority: 0.4 },
];

/**
 * Member, staff and money areas. Keep these out of search crawlers. They are
 * still protected by auth and RLS, so this is a crawl hint, not an access control.
 */
export const PRIVATE_SEO_PATHS: readonly string[] = [
  "/admin",
  "/api/",
  "/auth",
  "/alerts",
  "/cashout",
  "/dashboard",
  "/messages",
  "/notifications",
  "/trader",
  "/wallet",
];
