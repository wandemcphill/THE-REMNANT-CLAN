import { createClient } from "@/lib/supabase/server";
import { DirectMessagesClient } from "@/components/messages/DirectMessagesClient";
import type { Profile } from "@/types/database";

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<{ partner?: string }>;
}) {
  const { partner } = await searchParams;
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
      .order("role", { ascending: true }),
  ]);

  let currentUser: Profile | null = null;
  let threads: never[] = [];

  if (user) {
    const [{ data: me }, { data: myThreads }] = await Promise.all([
      supabase.from("profiles").select("*").eq("id", user.id).maybeSingle(),
      supabase
        .from("dm_threads")
        .select(
          "*, founder:profiles!dm_threads_founder_id_fkey(*), counterpart:profiles!dm_threads_counterpart_id_fkey(*)"
        )
        .or(`founder_id.eq.${user.id},counterpart_id.eq.${user.id}`)
        .order("last_message_at", { ascending: false }),
    ]);
    currentUser = (me as Profile | null) ?? null;
    threads = (myThreads || []) as never[];
  }

  return (
    <DirectMessagesClient
      currentUser={currentUser}
      founderProfile={(founder as Profile | null) ?? null}
      eligibleCounterparts={(counterparts || []) as Profile[]}
      initialThreads={threads}
      preselectedPartnerId={partner}
    />
  );
}
