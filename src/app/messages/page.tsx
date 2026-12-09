import { PageFrame } from "@/components/layout/PageChrome";
import { PUBLIC_PROFILE_COLUMNS } from "@/lib/public-profile";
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
    supabase
      .from("profiles")
      .select(PUBLIC_PROFILE_COLUMNS)
      .eq("role", "mumcy_imisi")
      .limit(1)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select(PUBLIC_PROFILE_COLUMNS)
      .in("role", [
        "chief_moderator",
        "moderator",
        "gifter",
        "partner",
        "affiliate",
      ])
      .order("role", { ascending: true })
      .order("display_name", { ascending: true }),
    supabase.from("affiliate_communities").select("*"),
    supabase
      .from("affiliate_moderators")
      .select(`*, moderator:profiles!affiliate_moderators_user_id_fkey(${PUBLIC_PROFILE_COLUMNS})`),
    supabase
      .from("affiliate_community_members")
      .select(`*, member:profiles!affiliate_community_members_user_id_fkey(${PUBLIC_PROFILE_COLUMNS})`),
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
    const { data: owners } = await supabase
      .from("profiles")
      .select(PUBLIC_PROFILE_COLUMNS)
      .in("id", missingOwnerIds);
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
    } else {
      const lower = clean.toLowerCase();
      for (const p of profilePool.values()) {
        if (p.username.toLowerCase() === lower) {
          resolvedPartnerId = p.id;
          break;
        }
      }
    }
  }

  if (user) {
    const [{ data: me }, { data: myThreads }, { data: unreadRows }] =
      await Promise.all([
        supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
        supabase
          .from("dm_threads")
          .select(
            `*, founder:profiles!dm_threads_founder_id_fkey(${PUBLIC_PROFILE_COLUMNS}), counterpart:profiles!dm_threads_counterpart_id_fkey(${PUBLIC_PROFILE_COLUMNS}), affiliate:affiliate_communities(id, slug, community_name)`
          )
          .or(`founder_id.eq.${user.id},counterpart_id.eq.${user.id}`)
          .order("last_message_at", { ascending: false }),
        supabase
          .from("dm_messages")
          .select("id, thread_id")
          .eq("is_read", false)
          .neq("sender_id", user.id),
      ]);

    currentUser = (me as Profile | null) ?? null;
    threads = (myThreads || []) as DmThread[];

    for (const row of unreadRows || []) {
      const tid = row.thread_id as string;
      initialUnreadByThread[tid] = (initialUnreadByThread[tid] || 0) + 1;
    }

    if (currentUser) {
      const contactMap = new Map<string, DmDirectoryContact>();
      const addContact = (
        prof: Profile | null | undefined,
        channelTag: string,
        category: DmDirectoryContact["category"],
        affiliateId?: string | null
      ) => {
        if (!prof || prof.id === currentUser!.id) return;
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

      // TIER 1: Mumcy Imisi <-> Leadership, Gifters, Partners, Affiliates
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

      // TIER 2: Approved Affiliate <-> TRC Chief Moderators & Moderators (NO Gifters / NO Partners)
      if (myRole === "affiliate") {
        for (const p of specialProfiles) {
          if (p.role === "chief_moderator" || p.role === "moderator") {
            addContact(p, "TRC Moderation Desk", "staff", null);
          }
        }
      } else if (myRole === "chief_moderator" || myRole === "moderator") {
        for (const p of specialProfiles) {
          if (p.role === "affiliate") {
            addContact(p, "Approved TRC Affiliate", "affiliate", null);
          }
        }
      }

      // TIER 3A: Affiliates I own or moderate -> can message my Affiliate Moderators & Community Members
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

      for (const affId of managedAffiliateIds) {
        const affObj = affById.get(affId);
        if (!affObj) continue;
        if (affObj.owner_id) {
          addContact(
            profilePool.get(affObj.owner_id),
            `${affObj.community_name} · Head`,
            "affiliate",
            affId
          );
        }
        for (const modRow of allAffModsRaw || []) {
          if (modRow.affiliate_id === affId) {
            addContact(
              modRow.moderator as Profile | undefined,
              `${affObj.community_name} · Mod`,
              "community_mod",
              affId
            );
          }
        }
        for (const memRow of allAffMembersRaw || []) {
          if (memRow.affiliate_id === affId) {
            addContact(
              memRow.member as Profile | undefined,
              `${affObj.community_name} · Member`,
              "community_member",
              affId
            );
          }
        }
      }

      // TIER 3B: Affiliate Communities I subscribed to as a Community Member -> can message that Affiliate Head & Affiliate Mods
      const joinedAffiliateIds = (allAffMembersRaw || [])
        .filter((r) => r.user_id === currentUser!.id)
        .map((r) => r.affiliate_id as string);

      for (const affId of joinedAffiliateIds) {
        const affObj = affById.get(affId);
        if (!affObj) continue;
        if (affObj.owner_id) {
          const ownerProf = profilePool.get(affObj.owner_id);
          if (ownerProf && ownerProf.role === "affiliate") {
            addContact(
              ownerProf,
              `${affObj.community_name} · Community Head`,
              "affiliate",
              affId
            );
          }
        }
        for (const modRow of allAffModsRaw || []) {
          if (modRow.affiliate_id === affId) {
            addContact(
              modRow.moderator as Profile | undefined,
              `${affObj.community_name} · Moderator`,
              "community_mod",
              affId
            );
          }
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
        ].includes(myRole) ||
        managedAffiliateIds.size > 0 ||
        joinedAffiliateIds.length > 0 ||
        threads.length > 0;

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
    />
    </PageFrame>
  );
}
