import { getSiteUrl } from "@/lib/seo";

export interface AccomplishmentShareTargets {
  canonicalUrl: string;
  imageUrl: string;
  headline: string;
  whatsappUrl: string;
  xUrl: string;
  telegramUrl: string;
  facebookUrl: string;
  tiktokCaption: string;
  supportsDirectTikTokPost: false;
}

export function buildResultUrl(slug: string, origin?: string): string {
  const base = (origin || getSiteUrl()).replace(/\/+$/, "");
  return `${base}/results/${encodeURIComponent(slug.trim())}`;
}

export function buildResultCardImageUrl(slug: string, origin?: string): string {
  const base = (origin || getSiteUrl()).replace(/\/+$/, "");
  return `${base}/api/accomplishments/${encodeURIComponent(slug.trim())}/card`;
}

export function buildAccomplishmentShareTargets(input: {
  slug: string;
  title: string;
  username: string;
  origin?: string;
}): AccomplishmentShareTargets {
  const canonicalUrl = buildResultUrl(input.slug, input.origin);
  const imageUrl = buildResultCardImageUrl(input.slug, input.origin);
  const headline = `${input.title} on The Remnant Clan (@${input.username})`;
  const encodedText = encodeURIComponent(`${headline} — ${canonicalUrl}`);
  const encodedUrl = encodeURIComponent(canonicalUrl);
  const encodedHeadline = encodeURIComponent(headline);

  return {
    canonicalUrl,
    imageUrl,
    headline,
    whatsappUrl: `https://wa.me/?text=${encodedText}`,
    xUrl: `https://twitter.com/intent/tweet?text=${encodedHeadline}&url=${encodedUrl}`,
    telegramUrl: `https://t.me/share/url?url=${encodedUrl}&text=${encodedHeadline}`,
    facebookUrl: `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
    tiktokCaption: `${headline} #TheRemnantClan #TRCGame ${canonicalUrl}`,
    // Honest platform capability: direct TikTok upload uses Content Posting API only after approved app credentials
    supportsDirectTikTokPost: false,
  };
}
