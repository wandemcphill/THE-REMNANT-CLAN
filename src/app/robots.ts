import type { MetadataRoute } from "next";
import { getSiteUrl, PRIVATE_SEO_PATHS } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [...PRIVATE_SEO_PATHS],
    },
    sitemap: `${getSiteUrl()}/sitemap.xml`,
  };
}
