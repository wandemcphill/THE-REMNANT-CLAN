import { pageMetadata } from "@/lib/seo";
import { DirectoryHubNav } from "@/components/clan/ClanHubNavs";
import { PageFrame } from "@/components/layout/PageChrome";
import { isMissingProfileExpansionColumnError } from "@/lib/public-profile";
import { createClient } from "@/lib/supabase/server";
import {
  CommunityDirectoryClient,
  type DirectoryMemberCard,
  type DirectoryProfile,
} from "@/components/directory/CommunityDirectoryClient";

export const metadata = pageMetadata("/directory");

export default async function CommunityDirectoryPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const runProfilesQuery = async () => {
    const res = user
      ? await supabase
          .from("profiles")
          .select(
            "id, username, display_name, tiktok_handle, role, is_verified, avatar_url, city, state_of_origin, country, is_destiny_helper, privacy_settings, player_level, gifter_tier, follower_count"
          )
          .order("role", { ascending: true })
          .order("created_at", { ascending: true })
      : await supabase
          .from("profiles")
          .select(
            "id, username, display_name, tiktok_handle, role, is_verified, avatar_url, city, country, is_destiny_helper, privacy_settings, player_level, gifter_tier, follower_count"
          )
          .order("role", { ascending: true })
          .order("created_at", { ascending: true });
    if (isMissingProfileExpansionColumnError(res.error)) {
      return user
        ? await supabase
            .from("profiles")
            .select(
              "id, username, display_name, tiktok_handle, role, is_verified, avatar_url, city, state_of_origin, country, is_destiny_helper"
            )
            .order("role", { ascending: true })
            .order("created_at", { ascending: true })
        : await supabase
            .from("profiles")
            .select(
              "id, username, display_name, tiktok_handle, role, is_verified, avatar_url, city, country, is_destiny_helper"
            )
            .order("role", { ascending: true })
            .order("created_at", { ascending: true });
    }
    return res;
  };

  const [
    { data: profilesRaw },
    { data: membershipsRaw },
    { data: affiliatesRaw },
    { data: countRows },
  ] = await Promise.all([
    runProfilesQuery(),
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

  // Show all Leadership/Gifters/Partners/Affiliates, Subscribed Community Members, and members with completed location profiles
  // (excluding members who explicitly set discoverable = false).
  const entries: DirectoryMemberCard[] = ((profilesRaw || []) as Array<
    DirectoryProfile & { privacy_settings?: { discoverable?: boolean } | null }
  >)
    .filter((p) => {
      if (p.id !== user?.id && p.privacy_settings?.discoverable === false) {
        return false;
      }
      const comms = communitiesByUser.get(p.id) || [];
      return (
        p.role !== "member" ||
        p.is_destiny_helper ||
        comms.length > 0 ||
        Boolean(p.country && (p.city || p.state_of_origin))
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
