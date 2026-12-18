import { pageMetadata } from "@/lib/seo";
import { CommunityHubView } from "@/components/community/CommunityHubView";

export const metadata = pageMetadata("/community");

export default async function CommunityPage() {
  return <CommunityHubView />;
}
