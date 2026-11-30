import { createClient } from "@/lib/supabase/server";
import {
  CommunityDirectoryClient,
  type DirectoryMemberCard,
} from "@/components/directory/CommunityDirectoryClient";
import type { Profile } from "@/types/database";

export default async function CommunityDirectoryPage() {
  const supabase = await createClient();

  const [
    { data: profilesRaw },
    { data: membershipsRaw },
    { data: affiliatesRaw },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("*")
      .order("role", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("affiliate_community_members")
      .select(
        "user_id, affiliate:affiliate_communities(id, slug, community_name)"
      ),
    supabase
      .from("affiliate_communities")
      .select("id, slug, community_name")
      .order("community_name", { ascending: true }),
  ]);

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
  const entries: DirectoryMemberCard[] = ((profilesRaw || []) as Profile[])
    .filter((p) => {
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
    <CommunityDirectoryClient
      entries={entries}
      affiliates={
        (affiliatesRaw || []) as {
          id: string;
          slug: string;
          community_name: string;
        }[]
      }
    />
  );
}
