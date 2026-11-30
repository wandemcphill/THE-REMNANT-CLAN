import { createClient } from "@/lib/supabase/server";
import { DirectMessagesClient } from "@/components/messages/DirectMessagesClient";
import { canDirectMessageFounder } from "@/lib/clan-config";
import type { DmMessage, DmThread, Profile } from "@/types/database";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ partner?: string; thread?: string }>;
}) {
  const { partner, thread } = await searchParams;
  const supabase = await createClient();

  const [
    {
      data: { user },
    },
    { data: founder },
    { data: counterparts },
  ] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("profiles")
      .select("*")
      .eq("role", "mumcy_imisi")
      .limit(1)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("*")
      .in("role", [
        "chief_moderator",
        "moderator",
        "gifter",
        "partner",
        "affiliate",
      ])
      .order("role", { ascending: true })
      .order("display_name", { ascending: true }),
  ]);

  const founderProfile = (founder as Profile | null) ?? null;
  const eligibleCounterparts = (counterparts || []) as Profile[];

  let currentUser: Profile | null = null;
  let threads: DmThread[] = [];
  const initialUnreadByThread: Record<string, number> = {};
  let resolvedPartnerId: string | undefined;
  let initialActiveThreadId: string | null = null;
  let initialMessages: DmMessage[] = [];

  if (partner) {
    const clean = partner.trim().replace(/^@/, "");
    if (UUID_RE.test(clean)) {
      resolvedPartnerId = clean;
    } else {
      const lower = clean.toLowerCase();
      const matched =
        (founderProfile && founderProfile.username.toLowerCase() === lower
          ? founderProfile
          : null) ||
        eligibleCounterparts.find((p) => p.username.toLowerCase() === lower);
      if (matched) {
        resolvedPartnerId = matched.id;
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
            "*, founder:profiles!dm_threads_founder_id_fkey(*), counterpart:profiles!dm_threads_counterpart_id_fkey(*)"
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

    if (currentUser && canDirectMessageFounder(currentUser.role)) {
      if (thread && threads.some((t) => t.id === thread)) {
        initialActiveThreadId = thread;
      } else if (resolvedPartnerId && founderProfile) {
        const isMeFounder = currentUser.role === "mumcy_imisi";
        const targetFounderId = isMeFounder ? currentUser.id : founderProfile.id;
        const targetCounterpartId = isMeFounder
          ? resolvedPartnerId
          : currentUser.id;
        const matchedThread = threads.find(
          (t) =>
            t.founder_id === targetFounderId &&
            t.counterpart_id === targetCounterpartId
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

  return (
    <DirectMessagesClient
      currentUser={currentUser}
      founderProfile={founderProfile}
      eligibleCounterparts={eligibleCounterparts}
      initialThreads={threads}
      initialActiveThreadId={initialActiveThreadId}
      initialMessages={initialMessages}
      initialUnreadByThread={initialUnreadByThread}
      preselectedPartnerId={resolvedPartnerId}
    />
  );
}
