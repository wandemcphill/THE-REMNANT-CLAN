import {
  CARD_HEIGHT,
  CARD_WIDTH,
  renderAccomplishmentCardImage,
} from "@/lib/accomplishments/card-renderer";

export const runtime = "nodejs";
export const alt = "The Remnant Clan Verified Achievement Card";
export const size = {
  width: CARD_WIDTH,
  height: CARD_HEIGHT,
};
export const contentType = "image/png";

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return renderAccomplishmentCardImage(slug);
}
