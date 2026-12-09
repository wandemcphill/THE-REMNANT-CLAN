import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import { CampaignsMemberClient } from "@/components/campaigns/CampaignsMemberClient";

export default async function WalletCampaignsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data } = await supabase.rpc("trc_campaign_list_active");
  const campaigns = Array.isArray(data) ? data : [];

  return (
    
    <PageFrame>
    <CampaignsMemberClient
      signedIn={Boolean(user)}
      initialCampaigns={campaigns as never[]}
    />
    </PageFrame>
  );
}
