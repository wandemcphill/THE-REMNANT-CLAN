import { redirect } from "next/navigation";

/** Older campaign alerts stored /campaigns. The member screen is the wallet. */
export default function CampaignsRedirectPage() {
  redirect("/wallet/campaigns");
}
