import { PageFrame } from "@/components/layout/PageChrome";
import {
  PUBLIC_PROFILE_COLUMNS,
  withPublicProfileColumns,
} from "@/lib/public-profile";
import { createClient } from "@/lib/supabase/server";
import {
  DirectMessagesClient,
  type DmDirectoryContact,
} from "@/components/messages/DirectMessagesClient";
import type {
  AffiliateCommunity,
  DmMessage,
  DmThread,
  Profile,
} from "@/types/database";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ partner?: string; thread?: string; affiliate?: string }>;
}) {
  const { partner, thread, affiliate: affiliateParam } = await searchParams;
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: founder },
    { data: staffAndEligible },
    { data: affiliatesRaw },
    { data: allAffModsRaw },
    { data: allAffMembersRaw },
  ] = await Promise.all([
    supabase.auth.getUser(),
    withPublicProfileColumns((cols) =>
      supabase
        .from("profiles")
        .select(cols)
        .eq("role", "mumcy_imisi")
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .limit(1)
        .maybeSingle(),
    ),
    withPublicProfileColumns((cols) =>
      supabase
        .from("profiles")
        .select(cols)
        .in("role", [
          "chief_moderator",
          "moderator",
          "gifter",
          "partner",
          "affiliate",
        ])
        .order("role", { ascending: true })
        .order("display_name", { ascending: true }),
    ),
    supabase.from("affiliate_communities").select("*"),
    withPublicProfileColumns((cols) =>
      supabase
        .from("affiliate_moderators")
        .select(`*, moderator:profiles!affiliate_moderators_user_id_fkey(${cols})`),
    ),
    withPublicProfileColumns((cols) =>
      supabase
        .from("affiliate_community_members")
        .select(`*, member:profiles!affiliate_community_members_user_id_fkey(${cols})`),
    ),
  ]);

  const founderProfile = (founder as Profile | null) ?? null;
  // Rows carry only PUBLIC_PROFILE_COLUMNS; hidden columns are absent at runtime.
  const specialProfiles = (staffAndEligible || []) as unknown as Profile[];
  const affiliates = (affiliatesRaw || []) as AffiliateCommunity[];
  const affById = new Map(affiliates.map((a) => [a.id, a]));

  // Collect owner profiles that may not already be in specialProfiles
  const missingOwnerIds = affiliates
    .map((a) => a.owner_id)
    .filter(
      (id): id is string =>
        Boolean(id) &&
        id !== founderProfile?.id &&
        !specialProfiles.some((p) => p.id === id)
    );

  let extraOwnerProfiles: Profile[] = [];
  if (missingOwnerIds.length > 0) {
    const { data: owners } = await withPublicProfileColumns((cols) =>
      supabase.from("profiles").select(cols).in("id", missingOwnerIds),
    );
    extraOwnerProfiles = (owners || []) as unknown as Profile[];
  }

  const profilePool = new Map<string, Profile>();
  if (founderProfile) profilePool.set(founderProfile.id, founderProfile);
  for (const p of specialProfiles) profilePool.set(p.id, p);
  for (const p of extraOwnerProfiles) profilePool.set(p.id, p);
  for (const row of allAffModsRaw || []) {
    const p = row.moderator as Profile | undefined;
    if (p) profilePool.set(p.id, p);
  }
  for (const row of allAffMembersRaw || []) {
    const p = row.member as Profile | undefined;
    if (p) profilePool.set(p.id, p);
  }

  let currentUser: Profile | null = null;
  let threads: DmThread[] = [];
  const initialUnreadByThread: Record<string, number> = {};
  const directoryContacts: DmDirectoryContact[] = [];
  let canUseDirectMessages = false;
  let resolvedPartnerId: string | undefined;
  let resolvedAffiliateId: string | undefined;
  let initialActiveThreadId: string | null = null;
  let initialMessages: DmMessage[] = [];
  let preselectedMemberProfile: Profile | null = null;

  if (affiliateParam) {
    const foundAff = affiliates.find(
      (a) => a.id === affiliateParam || a.slug === affiliateParam
    );
    if (foundAff) resolvedAffiliateId = foundAff.id;
  }

  if (partner) {
    const clean = partner.trim().replace(/^@/, "");
    if (UUID_RE.test(clean)) {
      resolvedPartnerId = clean;
      const { data: partnerRow } = await supabase
        .from("profiles")
        .select(PUBLIC_PROFILE_COLUMNS)
        .eq("id", clean)
        .maybeSingle();
      if (partnerRow) {
        const prof = partnerRow as unknown as Profile;
        if (prof.role === "member") preselectedMemberProfile = prof;
      }
    } else {
      const lower = clean.toLowerCase();
      for (const p of profilePool.values()) {
        if (p.username.toLowerCase() === lower) {
          resolvedPartnerId = p.id;
          break;
        }
      }
      if (!resolvedPartnerId) {
        const { data: partnerRow } = await supabase
          .from("profiles")
          .select(PUBLIC_PROFILE_COLUMNS)
          .ilike("username", clean)
          .maybeSingle();
        if (partnerRow) {
          const prof = partnerRow as unknown as Profile;
          resolvedPartnerId = prof.id;
          if (prof.role === "member") preselectedMemberProfile = prof;
        }
      }
    }
  }

  if (user) {
    const [{ data: me }, { data: myThreads }, { data: unreadRows }] =
      await Promise.all([
        supabase.rpc("trc_get_my_profile"),
        withPublicProfileColumns((cols) =>
          supabase
            .from("dm_threads")
            .select(
              `*, founder:profiles!dm_threads_founder_id_fkey(${cols}), counterpart:profiles!dm_threads_counterpart_id_fkey(${cols}), affiliate:affiliate_communities(id, slug, community_name)`
            )
            .or(`founder_id.eq.${user.id},counterpart_id.eq.${user.id}`)
            .order("last_message_at", { ascending: false })
        ),
        supabase
          .from("dm_messages")
          .select("id, thread_id")
          .eq("is_read", false)
          .neq("sender_id", user.id),
      ]);

    currentUser = (me as unknown as Profile | null) ?? null;
    threads = (myThreads || []) as DmThread[];

    for (const row of unreadRows || []) {
      const tid = row.thread_id as string;
      initialUnreadByThread[tid] = (initialUnreadByThread[tid] || 0) + 1;
    }

    if (currentUser) {
      const contactMap = new Map<string, DmDirectoryContact>();
      const { data: dmDirectoryRows, error: dmDirectoryError } = await supabase.rpc(
        "trc_list_directory_profiles",
      );
      if (dmDirectoryError) {
        throw new Error("The privacy-filtered member messaging directory is unavailable");
      }
      const memberRequestTargets = new Set(
        ((dmDirectoryRows || []) as unknown as Array<
          Profile & { discoverable?: boolean; allow_dm_requests?: boolean }
        >)
          .filter(
            (p) =>
              p.role === "member" &&
              p.discoverable !== false &&
              p.allow_dm_requests !== false,
          )
          .map((p) => p.id),
      );
      const addContact = (
        prof: Profile | null | undefined,
        channelTag: string,
        category: DmDirectoryContact["category"],
        affiliateId?: string | null
      ) => {
        if (!prof || prof.id === currentUser!.id) return;
        if (
          prof.role === "member" &&
          category === "community_member" &&
          !memberRequestTargets.has(prof.id)
        ) {
          return;
        }
        // Enforce strict Affiliate <-> Gifter/Partner ban in directory too
        if (
          (currentUser!.role === "affiliate" &&
            (prof.role === "gifter" || prof.role === "partner")) ||
          ((currentUser!.role === "gifter" ||
            currentUser!.role === "partner") &&
            prof.role === "affiliate")
        ) {
          return;
        }
        if (!contactMap.has(prof.id)) {
          contactMap.set(prof.id, {
            profile: prof,
            channelTag,
            category,
            affiliateId: affiliateId ?? null,
          });
        }
      };

      const myRole = currentUser.role;

      // TIER 1 (Authoritative PRD §6.9 / 20261246): Mumcy Imisi <-> Leadership, Gifters, Partners, Approved Affiliates
      if (myRole === "mumcy_imisi") {
        for (const p of specialProfiles) {
          const cat: DmDirectoryContact["category"] =
            p.role === "chief_moderator" || p.role === "moderator"
              ? "staff"
              : p.role === "gifter"
              ? "gifter"
              : p.role === "partner"
              ? "partner"
              : "affiliate";
          addContact(p, "HQ Leadership Line", cat, null);
        }
      } else if (
        ["chief_moderator", "moderator", "gifter", "partner", "affiliate"].includes(
          myRole
        )
      ) {
        addContact(founderProfile, "Founder Direct Line", "founder", null);
      }

      const managedAffiliateIds = new Set<string>();
      for (const a of affiliates) {
        if (a.owner_id === currentUser.id && myRole === "affiliate") {
          managedAffiliateIds.add(a.id);
        }
      }
      for (const m of allAffModsRaw || []) {
        if (m.user_id === currentUser.id) {
          managedAffiliateIds.add(m.affiliate_id as string);
        }
      }

      if (managedAffiliateIds.size > 0) {
        for (const row of allAffModsRaw || []) {
          const affId = row.affiliate_id as string;
          if (!managedAffiliateIds.has(affId)) continue;
          const aff = affById.get(affId);
          addContact(
            row.moderator as Profile | undefined,
            aff ? `${aff.community_name} Mod` : "Affiliate Moderator",
            "community_mod",
            affId
          );
        }
        for (const row of allAffMembersRaw || []) {
          const affId = row.affiliate_id as string;
          if (!managedAffiliateIds.has(affId)) continue;
          const aff = affById.get(affId);
          addContact(
            row.member as Profile | undefined,
            aff ? `${aff.community_name} Member` : "Affiliate Member",
            "community_member",
            affId
          );
        }
      }

      // Ordinary member social contacts directory (strictly role = 'member', never protected roles,
      // and honoring discoverable / allow_dm_requests / block boundaries).
      if (myRole === "member" && currentUser) {
        const { data: blocksRaw } = await supabase
          .from("trc_dm_blocks")
          .select("blocker_user_id, blocked_user_id")
          .or(`blocker_user_id.eq.${currentUser.id},blocked_user_id.eq.${currentUser.id}`)
          .then((res) => (res.error ? { data: [] } : res));

        const blockedIds = new Set<string>();
        for (const b of (blocksRaw ?? []) as Array<{
          blocker_user_id: string;
          blocked_user_id: string;
        }>) {
          blockedIds.add(
            b.blocker_user_id === currentUser.id ? b.blocked_user_id : b.blocker_user_id,
          );
        }

        const memberRows = ((dmDirectoryRows || []) as unknown as Array<
          Profile & { discoverable?: boolean; allow_dm_requests?: boolean }
        >)
          .filter(
            (mp) =>
              mp.role === "member" &&
              mp.id !== currentUser!.id &&
              mp.discoverable !== false &&
              mp.allow_dm_requests !== false &&
              !blockedIds.has(mp.id),
          )
          .sort((a, b) => Number(b.player_level ?? 0) - Number(a.player_level ?? 0))
          .slice(0, 50);
        for (const mp of memberRows) {
          addContact(mp, `Level ${mp.player_level ?? 0} Member`, "community_member", null);
        }
      }

      directoryContacts.push(...contactMap.values());
      canUseDirectMessages =
        [
          "mumcy_imisi",
          "chief_moderator",
          "moderator",
          "gifter",
          "partner",
          "affiliate",
          "member",
        ].includes(myRole) || threads.length > 0;

      if (
        preselectedMemberProfile &&
        !memberRequestTargets.has(preselectedMemberProfile.id) &&
        !threads.some(
          (t) =>
            (t.founder_id === currentUser!.id &&
              t.counterpart_id === preselectedMemberProfile!.id) ||
            (t.founder_id === preselectedMemberProfile!.id &&
              t.counterpart_id === currentUser!.id),
        )
      ) {
        preselectedMemberProfile = null;
        resolvedPartnerId = undefined;
      }

      if (canUseDirectMessages) {
        if (thread && threads.some((t) => t.id === thread)) {
          initialActiveThreadId = thread;
        } else if (resolvedPartnerId) {
          const matchedThread = threads.find(
            (t) =>
              (t.founder_id === currentUser!.id &&
                t.counterpart_id === resolvedPartnerId) ||
              (t.founder_id === resolvedPartnerId &&
                t.counterpart_id === currentUser!.id)
          );
          initialActiveThreadId = matchedThread?.id ?? threads[0]?.id ?? null;
        } else {
          initialActiveThreadId = threads[0]?.id ?? null;
        }

        if (initialActiveThreadId) {
          const { data: firstMessages } = await supabase
            .from("dm_messages")
            .select("*")
            .eq("thread_id", initialActiveThreadId)
            .order("created_at", { ascending: true });
          initialMessages = (firstMessages || []) as DmMessage[];
        }
      }
    }
  }

  return (
    <PageFrame>
    <DirectMessagesClient
      currentUser={currentUser}
      canUseDirectMessages={canUseDirectMessages}
      directoryContacts={directoryContacts}
      initialThreads={threads}
      initialActiveThreadId={initialActiveThreadId}
      initialMessages={initialMessages}
      initialUnreadByThread={initialUnreadByThread}
      preselectedPartnerId={resolvedPartnerId}
      preselectedAffiliateId={resolvedAffiliateId}
      preselectedMemberProfile={preselectedMemberProfile}
    />
    </PageFrame>
  );
}
