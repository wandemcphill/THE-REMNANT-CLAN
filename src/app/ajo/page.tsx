import { pageMetadata } from "@/lib/seo";
import { PageFrame } from "@/components/layout/PageChrome";
import { AjoHubClient } from "@/components/ajo/AjoHubClient";

export const dynamic = "force-dynamic";
export const metadata = pageMetadata("/ajo");

export default async function AjoPage() {
  return (
    <PageFrame width="wide">
      <AjoHubClient />
    </PageFrame>
  );
}
