import { describe, expect, it } from "vitest";
import {
  DEVELOPMENT_SITE_URL,
  FOUNDER_TIKTOK_URL,
  PAGE_SEO,
  organizationJsonLd,
  pageMetadata,
  PRIVATE_SEO_PATHS,
  PRODUCTION_SITE_URL,
  PUBLIC_SEO_ROUTES,
  getSiteUrl,
} from "./seo";

describe("getSiteUrl", () => {
  it("uses a valid NEXT_PUBLIC_APP_URL outside production and drops paths", () => {
    expect(getSiteUrl({ NODE_ENV: "development", NEXT_PUBLIC_APP_URL: "https://staging.example.com/" })).toBe(
      "https://staging.example.com",
    );
    expect(getSiteUrl({ NEXT_PUBLIC_APP_URL: "https://x.test/some/path" })).toBe(
      "https://x.test",
    );
  });

  it("keeps production canonical URLs on remnantclan.co even with a stale Render URL configured", () => {
    expect(
      getSiteUrl({
        NODE_ENV: "production",
        NEXT_PUBLIC_APP_URL: "https://the-remnant-clan-6s24.onrender.com",
      }),
    ).toBe(PRODUCTION_SITE_URL);
  });

  it("uses remnantclan.co as the production fallback when the variable is unset", () => {
    expect(PRODUCTION_SITE_URL).toBe("https://remnantclan.co");
    expect(getSiteUrl({ NODE_ENV: "production" })).toBe("https://remnantclan.co");
  });

  it("falls back to localhost outside production", () => {
    expect(getSiteUrl({ NODE_ENV: "development" })).toBe(DEVELOPMENT_SITE_URL);
  });

  it("rejects non-http schemes and garbage instead of emitting them", () => {
    expect(getSiteUrl({ NODE_ENV: "production", NEXT_PUBLIC_APP_URL: "javascript:alert(1)" })).toBe(
      PRODUCTION_SITE_URL,
    );
    expect(getSiteUrl({ NODE_ENV: "production", NEXT_PUBLIC_APP_URL: "not a url" })).toBe(
      PRODUCTION_SITE_URL,
    );
  });
});

describe("SEO route lists", () => {
  it("sitemap paths are unique, absolute and never private", () => {
    const paths = PUBLIC_SEO_ROUTES.map((r) => r.path);
    expect(new Set(paths).size).toBe(paths.length);
    for (const path of paths) {
      expect(path.startsWith("/")).toBe(true);
      expect(path.includes("[")).toBe(false);
      for (const blocked of PRIVATE_SEO_PATHS) {
        expect(path === blocked || path.startsWith(blocked.endsWith("/") ? blocked : `${blocked}/`)).toBe(false);
      }
    }
  });

  it("priorities are within the sitemap protocol range", () => {
    for (const route of PUBLIC_SEO_ROUTES) {
      expect(route.priority).toBeGreaterThanOrEqual(0);
      expect(route.priority).toBeLessThanOrEqual(1);
    }
  });
});

describe("per-page SEO copy", () => {
  it("every sitemap route has registered copy", () => {
    for (const route of PUBLIC_SEO_ROUTES) {
      expect(PAGE_SEO[route.path], route.path).toBeDefined();
    }
  });

  it("titles and descriptions fit search snippet limits", () => {
    for (const [path, seo] of Object.entries(PAGE_SEO)) {
      expect(seo.title.length, `${path} title`).toBeLessThanOrEqual(70);
      expect(seo.description.length, `${path} description`).toBeGreaterThanOrEqual(60);
      expect(seo.description.length, `${path} description`).toBeLessThanOrEqual(160);
    }
  });

  it("raffle copy never calls the draws free, and states the 18+ rule", () => {
    const raffle = PAGE_SEO["/raffle"];
    expect(raffle.description).toMatch(/18\+/);
    // "Not the free giveaways board" is allowed; the raffle itself must not be free.
    expect(`${raffle.title} ${raffle.description}`).not.toMatch(
      /\bfree (tickets|entry|draws?|raffles?)\b/i
    );
  });

  it("keeps giveaways SEO separate from the paid TRC Coin raffle", () => {
    const giveaways = PAGE_SEO["/giveaways"];
    const raffle = PAGE_SEO["/raffle"];
    expect(giveaways.title).toMatch(/Giveaways/i);
    expect(giveaways.description).toMatch(/\/raffle/);
    expect(giveaways.description.toLowerCase()).not.toMatch(/18\+/);
    expect(raffle.description.toLowerCase()).toMatch(/paid/);
    expect(raffle.description).toMatch(/giveaways/i);
    expect(PUBLIC_SEO_ROUTES.some((r) => r.path === "/giveaways")).toBe(true);
  });

  it("does not advertise TikTok coin resale or thrift until the owner approves that copy", () => {
    const copy = Object.values(PAGE_SEO)
      .map((seo) => `${seo.title} ${seo.description}`)
      .join(" ");
    expect(copy).not.toMatch(/tiktok coin|cheap|cheapest|thrift|cash ?out/i);
  });

  it("pageMetadata returns canonical, OpenGraph and Twitter fields for a registered route", () => {
    const meta = pageMetadata("/battles");
    expect(meta.title).toBe(PAGE_SEO["/battles"].title);
    expect(meta.alternates?.canonical).toBe("/battles");
    expect((meta.openGraph as { title?: string }).title).toBe(PAGE_SEO["/battles"].title);
    expect((meta.openGraph as { siteName?: string }).siteName).toBe(
      "TRC Gaming & Community Platform",
    );
    expect((meta.twitter as { card?: string }).card).toBe("summary_large_image");
    const ogImages = (meta.openGraph as { images?: Array<{ url?: string }> }).images;
    expect(ogImages?.[0]?.url).toMatch(/\/brand\/trc-hero\.jpg$/);
    expect((meta.twitter as { images?: string[] }).images?.[0]).toMatch(
      /\/brand\/trc-hero\.jpg$/
    );
  });

  it("pageMetadata refuses unregistered routes", () => {
    expect(() => pageMetadata("/does-not-exist")).toThrow(/No SEO copy/);
  });

  it("structured data clearly identifies TRC as a gaming and community platform", () => {
    const ld = organizationJsonLd("https://remnantclan.co") as {
      "@graph": Array<{
        "@type": string;
        name?: string;
        alternateName?: string[];
        description?: string;
        sameAs?: string[];
        url?: string;
        founder?: { name?: string; sameAs?: string[] };
        applicationCategory?: string;
        featureList?: string[];
      }>;
    };
    const org = ld["@graph"].find((node) => node["@type"] === "Organization");
    const website = ld["@graph"].find((node) => node["@type"] === "WebSite");
    const app = ld["@graph"].find((node) => node["@type"] === "WebApplication");

    expect(org?.url).toBe("https://remnantclan.co");
    expect(org?.name).toBe("The Remnant Clan (TRC)");
    expect(org?.alternateName).toContain("TRC Gaming Platform");
    expect(org?.description).toMatch(/online gaming/i);
    expect(org?.sameAs).toBeUndefined();
    expect(org?.founder?.name).toBe("Mumcy Imisi");
    expect(org?.founder?.sameAs).toEqual([FOUNDER_TIKTOK_URL]);
    expect(website?.name).toBe("TRC Gaming & Community Platform");
    expect(app?.applicationCategory).toBe("EntertainmentApplication");
    expect(app?.featureList).toContain("Live trivia and quiz competitions");
  });
});