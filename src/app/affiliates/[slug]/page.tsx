import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AffiliateDetailClient } from "@/components/affiliates/AffiliateDetailClient";
import type { AffiliateCommunity, Profile } from "@/types/database";

export default async function AffiliateDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const supabase = await createClient();

  const [{ data: affRow }, { data: authData }] = await Promise.all([
    supabase
      .from("affiliate_communities")
      .select("*")
      .eq("slug", slug)
      .maybeSingle(),
    supabase.auth.getUser(),
  ]);

  if (!affRow) notFound();

  let currentUser: Profile | null = null;
  if (authData.user) {
    const { data: me } = await supabase
      .from("profiles")
      .select("*")
      .eq("id", authData.user.id)
      .maybeSingle();
    currentUser = (me as Profile | null) ?? null;
  }

  return (
    <AffiliateDetailClient
      affiliate={affRow as AffiliateCommunity}
      currentUser={currentUser}
    />
  );
}
