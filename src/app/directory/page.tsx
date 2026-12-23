import { pageMetadata } from "@/lib/seo";
import { DirectoryHubNav } from "@/components/clan/ClanHubNavs";
import { PageFrame } from "@/components/layout/PageChrome";
import { createClient } from "@/lib/supabase/server";
import {
  CommunityDirectoryClient,
  type DirectoryMemberCard,
  type DirectoryProfile,
} from "@/components/directory/CommunityDirectoryClient";

export const metadata = pageMetadata("/directory");

export default async function CommunityDirectoryPage() {
  const supabase = await createClient();
  const [
    { data: profilesRaw, error: profilesError },
    { data: membershipsRaw },
    { data: affiliatesRaw },
    { data: countRows },
  ] = await Promise.all([
    supabase.rpc("trc_list_directory_profiles"),
    supabase
      .from("affiliate_community_members")
      .select(
        "user_id, affiliate:affiliate_communities(id, slug, community_name)"
      ),
    supabase
      .from("affiliate_communities")
      .select("id, slug, community_name")
      .order("community_name", { ascending: true }),
    supabase.rpc("affiliate_member_counts"),
  ]);

  if (profilesError) {
    throw new Error("The privacy-filtered member directory is unavailable");
  }

  const countsByAffiliate = new Map<string, number>();
  for (const row of (countRows || []) as Array<{ affiliate_id: string; member_count: number | string }>) {
    countsByAffiliate.set(row.affiliate_id, Number(row.member_count || 0));
  }

  const communitiesByUser = new Map<
    string,
    { id: string; slug: string; community_name: string }[]
  >();
  for (const row of membershipsRaw || []) {
    const uid = row.user_id as string;
    const aff = row.affiliate as unknown as {
      id: string;
      slug: string;
      community_name: string;
    } | null;
    if (!aff) continue;
    const cur = communitiesByUser.get(uid) || [];
    if (!cur.some((c) => c.id === aff.id)) cur.push(aff);
    communitiesByUser.set(uid, cur);
  }

  // Show leaders, helpers, affiliate members and members with a public city/country profile.
  // The directory RPC already omits members who have disabled discoverability.
  const directoryProfiles = (profilesRaw ?? []) as unknown as DirectoryProfile[];
  const entries: DirectoryMemberCard[] = directoryProfiles
    .filter((p) => {
      const comms = communitiesByUser.get(p.id) || [];
      return (
        p.role !== "member" ||
        p.is_destiny_helper ||
        comms.length > 0 ||
        Boolean(p.country && p.city)
      );
    })
    .map((profile) => ({
      profile,
      communities: communitiesByUser.get(profile.id) || [],
    }));

  return (
    
    <PageFrame>
      <DirectoryHubNav activeTab="members" />
    <CommunityDirectoryClient
      entries={entries}
      affiliates={
        ((affiliatesRaw || []) as {
          id: string;
          slug: string;
          community_name: string;
        }[]).map((aff) => {
          const count = countsByAffiliate.get(aff.id) ?? 0;
          return {
            ...aff,
            community_name:
              count > 0
                ? `${aff.community_name} (${count.toLocaleString()} members)`
                : aff.community_name,
          };
        })
      }
    />
    </PageFrame>
  );
}
