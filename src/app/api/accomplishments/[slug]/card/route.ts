import { renderAccomplishmentCardImage } from "@/lib/accomplishments/card-renderer";

export const runtime = "nodejs";

export async function GET(
  request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  const { slug } = await context.params;
  const origin = new URL(request.url).origin;
  return renderAccomplishmentCardImage(slug, origin);
}
