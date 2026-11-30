"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  CheckCheck,
  ExternalLink,
  HeartHandshake,
  Loader2,
  Lock,
  MessageSquareLock,
  Plus,
  Radio,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { ClanRole, DmMessage, DmThread, Profile } from "@/types/database";
import { canDirectMessageFounder, ROLE_META } from "@/lib/clan-config";

const MAX_DM_LENGTH = 1000;

type RoleFilter = "all" | "unread" | "staff" | "gifter" | "partner" | "affiliate";

function formatShortTime(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  const diffMs = now.getTime() - d.getTime();
  if (diffMs > 0 && diffMs < 7 * 86400_000) {
    return d.toLocaleDateString([], { weekday: "short" });
  }
  return d.toLocaleDateString([], { day: "numeric", month: "short" });
}

function formatDayHeading(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const todayKey = now.toDateString();
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === todayKey) return "Today";
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: d.getFullYear() !== now.getFullYear() ? "numeric" : undefined,
  });
}

function sortThreadsDesc(list: DmThread[]): DmThread[] {
  return [...list].sort(
    (a, b) =>
      new Date(b.last_message_at || 0).getTime() -
      new Date(a.last_message_at || 0).getTime()
  );
}

function getQuickStarters(role: ClanRole): string[] {
  switch (role) {
    case "mumcy_imisi":
      return [
        "Greeting from HQ! Checking in ahead of tonight's 8 PM LIVE.",
        "Thank you for standing with The Remnant Clan!",
        "Let's coordinate details for our upcoming Box Battle.",
      ];
    case "partner":
      return [
        "Hello Mumcy Imisi! Writing regarding a Brand Sponsorship / Giveaway.",
        "Sharing creative details for our upcoming Sponsored Arena slot.",
      ];
    case "gifter":
      return [
        "Blessings Mumcy Imisi! Checking in ahead of the next LIVE stream.",
        "Confirming support for the upcoming Box Game / Clan Giveaway.",
      ];
    case "affiliate":
      return [
        "Hello Mumcy Imisi! Sharing our Affiliate Community show update.",
        "Would love to coordinate a joint Clan raid / Box Game session.",
      ];
    default:
      return [
        "Moderator report: Ready on standby for the next TikTok LIVE.",
        "Sharing an update on Box Contestant / Clan verification queue.",
      ];
  }
}

export function DirectMessagesClient({
  currentUser,
  founderProfile,
  eligibleCounterparts,
  initialThreads,
  initialActiveThreadId,
  initialMessages,
  initialUnreadByThread,
  preselectedPartnerId,
}: {
  currentUser: Profile | null;
  founderProfile: Profile | null;
  eligibleCounterparts: Profile[];
  initialThreads: DmThread[];
  initialActiveThreadId: string | null;
  initialMessages: DmMessage[];
  initialUnreadByThread: Record<string, number>;
  preselectedPartnerId?: string;
}) {
  const router = useRouter();
  const isMeFounder = currentUser?.role === "mumcy_imisi";
  const eligible = Boolean(
    currentUser && canDirectMessageFounder(currentUser.role)
  );

  const [threads, setThreads] = useState<DmThread[]>(() =>
    sortThreadsDesc(initialThreads)
  );
  const [activeThreadId, setActiveThreadId] = useState<string | null>(
    initialActiveThreadId ?? initialThreads[0]?.id ?? null
  );
  const [messages, setMessages] = useState<DmMessage[]>(initialMessages);
  const [unreadByThread, setUnreadByThread] = useState<Record<string, number>>(
    initialUnreadByThread
  );
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [creatingThread, setCreatingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("all");
  const [error, setError] = useState<string | null>(null);
  const [realtimeReady, setRealtimeReady] = useState(false);
  const [mobileShowChat, setMobileShowChat] = useState<boolean>(() =>
    Boolean(!isMeFounder || preselectedPartnerId || initialThreads.length === 1)
  );

  const endRef = useRef<HTMLDivElement | null>(null);
  const activeThreadIdRef = useRef<string | null>(activeThreadId);
  const initialPreloadedThreadRef = useRef<string | null>(initialActiveThreadId);
  const threadsRef = useRef<DmThread[]>(threads);

  activeThreadIdRef.current = activeThreadId;
  threadsRef.current = threads;

  const totalUnread = useMemo(
    () => Object.values(unreadByThread).reduce((sum, n) => sum + (n || 0), 0),
    [unreadByThread]
  );

  // Sync global navigation unread badge whenever local unread map changes
  useEffect(() => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("trc:dm-unread-sync", {
          detail: { count: totalUnread },
        })
      );
    }
  }, [totalUnread]);

  // Smooth scroll to bottom when messages change
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, activeThreadId]);

  const markThreadRead = useCallback(
    async (threadId: string) => {
      if (!currentUser) return;
      setUnreadByThread((prev) => {
        if (!prev[threadId]) return prev;
        const next = { ...prev };
        delete next[threadId];
        return next;
      });

      const supabase = createClient();
      const { data, error: updateErr } = await supabase
        .from("dm_messages")
        .update({ is_read: true })
        .eq("thread_id", threadId)
        .neq("sender_id", currentUser.id)
        .eq("is_read", false)
        .select("id");

      if (!updateErr && data && data.length > 0) {
        const markedIds = new Set(data.map((r) => r.id as string));
        setMessages((prev) =>
          prev.map((m) => (markedIds.has(m.id) ? { ...m, is_read: true } : m))
        );
        router.refresh();
      }
    },
    [currentUser, router]
  );

  const fetchSingleThread = useCallback(
    async (threadId: string): Promise<DmThread | null> => {
      const supabase = createClient();
      const { data } = await supabase
        .from("dm_threads")
        .select(
          "*, founder:profiles!dm_threads_founder_id_fkey(*), counterpart:profiles!dm_threads_counterpart_id_fkey(*)"
        )
        .eq("id", threadId)
        .maybeSingle();
      return (data as DmThread | null) ?? null;
    },
    []
  );

  const ensureThreadWith = useCallback(
    async (otherUserId: string): Promise<DmThread | null> => {
      if (!currentUser || !founderProfile) return null;
      setError(null);

      const founderId = isMeFounder ? currentUser.id : founderProfile.id;
      const counterpartId = isMeFounder ? otherUserId : currentUser.id;

      if (founderId === counterpartId) {
        setError("Cannot open a direct message channel with yourself.");
        return null;
      }

      const localMatch = threadsRef.current.find(
        (t) => t.founder_id === founderId && t.counterpart_id === counterpartId
      );
      if (localMatch) {
        setActiveThreadId(localMatch.id);
        setMobileShowChat(true);
        return localMatch;
      }

      setCreatingThread(true);
      try {
        const supabase = createClient();
        const selectSpec =
          "*, founder:profiles!dm_threads_founder_id_fkey(*), counterpart:profiles!dm_threads_counterpart_id_fkey(*)";

        // Check database first to avoid duplicate-key race conditions
        const { data: existingRow } = await supabase
          .from("dm_threads")
          .select(selectSpec)
          .eq("founder_id", founderId)
          .eq("counterpart_id", counterpartId)
          .maybeSingle();

        if (existingRow) {
          const threadObj = existingRow as DmThread;
          setThreads((prev) =>
            sortThreadsDesc(
              prev.some((t) => t.id === threadObj.id)
                ? prev
                : [threadObj, ...prev]
            )
          );
          setActiveThreadId(threadObj.id);
          setMobileShowChat(true);
          return threadObj;
        }

        const { data: createdRow, error: insertErr } = await supabase
          .from("dm_threads")
          .insert({
            founder_id: founderId,
            counterpart_id: counterpartId,
            subject: "Direct Leadership Channel",
          })
          .select(selectSpec)
          .single();

        if (insertErr) {
          // Recover cleanly if a concurrent request created the thread simultaneously
          if (insertErr.code === "23505") {
            const { data: retryRow } = await supabase
              .from("dm_threads")
              .select(selectSpec)
              .eq("founder_id", founderId)
              .eq("counterpart_id", counterpartId)
              .maybeSingle();
            if (retryRow) {
              const recovered = retryRow as DmThread;
              setThreads((prev) =>
                sortThreadsDesc(
                  prev.some((t) => t.id === recovered.id)
                    ? prev
                    : [recovered, ...prev]
                )
              );
              setActiveThreadId(recovered.id);
              setMobileShowChat(true);
              return recovered;
            }
          }
          setError(insertErr.message);
          return null;
        }

        const created = createdRow as DmThread;
        setThreads((prev) =>
          sortThreadsDesc(
            prev.some((t) => t.id === created.id) ? prev : [created, ...prev]
          )
        );
        setActiveThreadId(created.id);
        setMobileShowChat(true);
        return created;
      } finally {
        setCreatingThread(false);
      }
    },
    [currentUser, founderProfile, isMeFounder]
  );

  // Handle ?partner=<uuid> deep link on arrival
  useEffect(() => {
    if (!eligible || !currentUser || !founderProfile || !preselectedPartnerId) {
      return;
    }
    const targetId = isMeFounder ? preselectedPartnerId : founderProfile.id;
    if (targetId === currentUser.id) return;
    void ensureThreadWith(targetId);
  }, [
    eligible,
    currentUser,
    founderProfile,
    isMeFounder,
    preselectedPartnerId,
    ensureThreadWith,
  ]);

  // Load messages when activeThreadId changes + mark incoming messages read
  useEffect(() => {
    if (!eligible || !currentUser || !activeThreadId) {
      if (!activeThreadId) setMessages([]);
      return;
    }

    let cancelled = false;

    // Skip redundant client fetch on initial SSR-hydrated thread
    if (initialPreloadedThreadRef.current === activeThreadId) {
      initialPreloadedThreadRef.current = null;
      void markThreadRead(activeThreadId);
      return;
    }

    setLoadingMessages(true);
    const supabase = createClient();
    supabase
      .from("dm_messages")
      .select("*")
      .eq("thread_id", activeThreadId)
      .order("created_at", { ascending: true })
      .then(({ data, error: fetchErr }) => {
        if (cancelled) return;
        setLoadingMessages(false);
        if (fetchErr) {
          setError(fetchErr.message);
          return;
        }
        setMessages((data || []) as DmMessage[]);
        void markThreadRead(activeThreadId);
      });

    return () => {
      cancelled = true;
    };
  }, [eligible, currentUser, activeThreadId, markThreadRead]);

  // Persistent realtime subscription for both dm_threads and dm_messages
  useEffect(() => {
    if (!eligible || !currentUser) return;

    const supabase = createClient();
    const channel = supabase
      .channel(`dm-inbox-${currentUser.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "dm_threads",
        },
        async (payload) => {
          if (payload.eventType === "INSERT" || payload.eventType === "UPDATE") {
            const raw = payload.new as DmThread;
            if (
              raw.founder_id !== currentUser.id &&
              raw.counterpart_id !== currentUser.id
            ) {
              return;
            }
            const existing = threadsRef.current.find((t) => t.id === raw.id);
            if (existing) {
              setThreads((prev) =>
                sortThreadsDesc(
                  prev.map((t) =>
                    t.id === raw.id
                      ? {
                          ...t,
                          subject: raw.subject,
                          last_message_preview: raw.last_message_preview,
                          last_message_at: raw.last_message_at,
                        }
                      : t
                  )
                )
              );
            } else {
              const hydrated = await fetchSingleThread(raw.id);
              if (hydrated) {
                setThreads((prev) =>
                  sortThreadsDesc(
                    prev.some((t) => t.id === hydrated.id)
                      ? prev
                      : [hydrated, ...prev]
                  )
                );
                if (!activeThreadIdRef.current) {
                  setActiveThreadId(hydrated.id);
                }
              }
            }
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "dm_messages",
        },
        async (payload) => {
          const msg = payload.new as DmMessage;
          const currentActive = activeThreadIdRef.current;

          // Update thread preview + sort order immediately
          const knownThread = threadsRef.current.some(
            (t) => t.id === msg.thread_id
          );
          if (knownThread) {
            setThreads((prev) =>
              sortThreadsDesc(
                prev.map((t) =>
                  t.id === msg.thread_id
                    ? {
                        ...t,
                        last_message_preview: msg.body.slice(0, 140),
                        last_message_at: msg.created_at,
                      }
                    : t
                )
              )
            );
          } else {
            const hydrated = await fetchSingleThread(msg.thread_id);
            if (hydrated) {
              setThreads((prev) =>
                sortThreadsDesc(
                  prev.some((t) => t.id === hydrated.id)
                    ? prev
                    : [hydrated, ...prev]
                )
              );
            }
          }

          if (msg.thread_id === currentActive) {
            setMessages((prev) =>
              prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
            );
            if (msg.sender_id !== currentUser.id) {
              void markThreadRead(msg.thread_id);
            }
          } else if (msg.sender_id !== currentUser.id) {
            setUnreadByThread((prev) => ({
              ...prev,
              [msg.thread_id]: (prev[msg.thread_id] || 0) + 1,
            }));
          }
        }
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "dm_messages",
        },
        (payload) => {
          const updated = payload.new as DmMessage;
          if (updated.thread_id === activeThreadIdRef.current) {
            setMessages((prev) =>
              prev.map((m) => (m.id === updated.id ? { ...m, ...updated } : m))
            );
          }
        }
      )
      .subscribe((status) => {
        setRealtimeReady(status === "SUBSCRIBED");
      });

    return () => {
      setRealtimeReady(false);
      void supabase.removeChannel(channel);
    };
  }, [eligible, currentUser, fetchSingleThread, markThreadRead]);

  async function handleSendMessage(e?: React.FormEvent, presetBody?: string) {
    if (e) e.preventDefault();
    if (!currentUser || sending) return;

    const body = (presetBody ?? text).trim();
    if (!body) return;
    if (body.length > MAX_DM_LENGTH) {
      setError(`Messages must be ${MAX_DM_LENGTH} characters or fewer.`);
      return;
    }

    setError(null);
    setSending(true);

    try {
      let targetThreadId = activeThreadId;

      // Auto-open/create Mumcy Imisi direct thread on first send for eligible counterparts
      if (!targetThreadId && !isMeFounder && founderProfile) {
        const ensured = await ensureThreadWith(founderProfile.id);
        if (!ensured) return;
        targetThreadId = ensured.id;
      }

      if (!targetThreadId) {
        setError("Please select a channel first.");
        return;
      }

      if (!presetBody) {
        setText("");
      }

      const supabase = createClient();
      const { data, error: sendErr } = await supabase
        .from("dm_messages")
        .insert({
          thread_id: targetThreadId,
          sender_id: currentUser.id,
          body,
        })
        .select("*")
        .single();

      if (sendErr) {
        if (!presetBody) setText(body);
        setError(sendErr.message);
        return;
      }

      if (data) {
        const sent = data as DmMessage;
        setMessages((prev) =>
          prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]
        );
        setThreads((prev) =>
          sortThreadsDesc(
            prev.map((t) =>
              t.id === targetThreadId
                ? {
                    ...t,
                    last_message_preview: sent.body.slice(0, 140),
                    last_message_at: sent.created_at,
                  }
                : t
            )
          )
        );
      }
    } finally {
      setSending(false);
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSendMessage();
    }
  }

  // Filtered threads & unstarted directory contacts for Mumcy Imisi
  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return threads.filter((t) => {
      const other = isMeFounder ? t.counterpart : t.founder;
      const unread = unreadByThread[t.id] || 0;

      if (roleFilter === "unread" && unread === 0) return false;
      if (
        roleFilter === "staff" &&
        other &&
        !["chief_moderator", "moderator"].includes(other.role)
      ) {
        return false;
      }
      if (
        roleFilter !== "all" &&
        roleFilter !== "unread" &&
        roleFilter !== "staff" &&
        other?.role !== roleFilter
      ) {
        return false;
      }

      if (!q) return true;
      const hay = [
        other?.display_name,
        other?.username,
        other?.tiktok_handle,
        other ? ROLE_META[other.role].label : "",
        t.last_message_preview,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [threads, isMeFounder, unreadByThread, roleFilter, searchQuery]);

  const unstartedCounterparts = useMemo(() => {
    if (!isMeFounder) return [];
    const connectedIds = new Set(threads.map((t) => t.counterpart_id));
    const q = searchQuery.trim().toLowerCase();
    return eligibleCounterparts.filter((person) => {
      if (connectedIds.has(person.id)) return false;
      if (roleFilter === "unread") return false;
      if (
        roleFilter === "staff" &&
        !["chief_moderator", "moderator"].includes(person.role)
      ) {
        return false;
      }
      if (
        roleFilter !== "all" &&
        roleFilter !== "staff" &&
        person.role !== roleFilter
      ) {
        return false;
      }
      if (!q) return true;
      return [
        person.display_name,
        person.username,
        person.tiktok_handle,
        ROLE_META[person.role].label,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [isMeFounder, threads, eligibleCounterparts, roleFilter, searchQuery]);

  if (!currentUser) {
    return (
      <div className="trc-card-glow rounded-3xl p-8 text-center max-w-lg mx-auto">
        <MessageSquareLock className="h-10 w-10 text-amber-300 mx-auto mb-3" />
        <h1 className="text-xl font-black text-white">
          Leadership Direct Messaging
        </h1>
        <p className="mt-2 text-xs text-zinc-400 leading-relaxed">
          Sign in with an authorized Chief Moderator, Moderator, Gifter, Partner,
          or Affiliate account to message Mumcy Imisi directly.
        </p>
        <Link
          href="/auth"
          className="mt-5 inline-block trc-gold-btn rounded-xl px-5 py-2.5 text-xs"
        >
          Sign In
        </Link>
      </div>
    );
  }

  if (!eligible) {
    return (
      <div className="trc-card-glow rounded-3xl p-8 max-w-xl mx-auto space-y-4">
        <div className="flex items-center gap-3">
          <div className="rounded-2xl bg-amber-400/15 border border-amber-400/35 p-3 text-amber-300">
            <Lock className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-white">
              Protected Leadership Messaging Policy
            </h1>
            <p className="text-xs text-zinc-400">
              No member-to-member private messaging on The Remnant Clan
            </p>
          </div>
        </div>
        <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
          To keep The Remnant Clan safe, spam-free, and focused, private 1-on-1
          Direct Messages are strictly reserved between{" "}
          <strong className="text-amber-300">Mumcy Imisi</strong> and official{" "}
          <strong className="text-white">
            Chief Moderators, Moderators, Gifters, Sponsors/Partners, and
            Affiliate Owners
          </strong>
          .
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
          <Link
            href="/live"
            className="flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 py-3 text-xs font-bold text-white hover:border-amber-400/40"
          >
            <Radio className="h-4 w-4 text-rose-400" /> Join Public LIVE Chat
          </Link>
          <Link
            href="/help"
            className="trc-gold-btn flex items-center justify-center gap-2 rounded-xl py-3 text-xs"
          >
            <HeartHandshake className="h-4 w-4" /> Submit a Help Request
          </Link>
        </div>
      </div>
    );
  }

  const activeThread = threads.find((t) => t.id === activeThreadId) ?? null;
  const activePartnerProfile: Profile | null = activeThread
    ? (isMeFounder ? activeThread.counterpart : activeThread.founder) ??
      (!isMeFounder ? founderProfile : null)
    : !isMeFounder
    ? founderProfile
    : null;

  const canComposeNow = Boolean(
    activeThread || (!isMeFounder && founderProfile)
  );
  const quickStarters = getQuickStarters(currentUser.role);

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300 flex items-center gap-2">
            <MessageSquareLock className="h-3.5 w-3.5" />
            <span>RLS-Protected 1-on-1 Direct Line</span>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[9px] font-extrabold tracking-normal ${
                realtimeReady
                  ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-300"
                  : "border-zinc-700 bg-zinc-800/80 text-zinc-400"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  realtimeReady ? "bg-emerald-400 animate-pulse" : "bg-zinc-500"
                }`}
              />
              {realtimeReady ? "Realtime Synced" : "Connecting"}
            </span>
          </div>
          <h1 className="mt-0.5 text-xl sm:text-2xl font-black text-white">
            {isMeFounder
              ? "Mumcy Imisi — Leadership, Gifters & Partners Inbox"
              : "Direct Channel with Mumcy Imisi"}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {totalUnread > 0 && (
            <span className="rounded-full border border-amber-400/45 bg-amber-400/15 px-3 py-1 text-[11px] font-extrabold text-amber-200 tabular-nums">
              {totalUnread} unread
            </span>
          )}
          {!isMeFounder && founderProfile && threads.length === 0 && (
            <button
              type="button"
              disabled={creatingThread}
              onClick={() => void ensureThreadWith(founderProfile.id)}
              className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs cursor-pointer disabled:opacity-60"
            >
              {creatingThread ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              <span>Initialize Channel</span>
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-[11px] font-bold text-rose-300 hover:text-white cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 lg:h-[calc(100vh-13.5rem)] lg:min-h-[560px] lg:max-h-[740px]">
        {/* Left Inbox / Channel Directory */}
        <div
          className={`lg:col-span-4 trc-card rounded-2xl p-3.5 flex-col overflow-hidden h-[560px] lg:h-full ${
            mobileShowChat ? "hidden lg:flex" : "flex"
          }`}
        >
          {isMeFounder ? (
            <div className="space-y-2.5 pb-3 border-b border-white/10">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search leader, gifter, partner..."
                  className="w-full rounded-xl border border-white/10 bg-black/50 pl-8 pr-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-amber-400/50 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
                {(
                  [
                    { id: "all", label: `All (${threads.length})` },
                    {
                      id: "unread",
                      label:
                        totalUnread > 0 ? `Unread (${totalUnread})` : "Unread",
                    },
                    { id: "staff", label: "Mods" },
                    { id: "gifter", label: "Gifters" },
                    { id: "partner", label: "Partners" },
                    { id: "affiliate", label: "Affiliates" },
                  ] as { id: RoleFilter; label: string }[]
                ).map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setRoleFilter(pill.id)}
                    className={`shrink-0 rounded-lg px-2.5 py-1 text-[10px] font-extrabold transition cursor-pointer ${
                      roleFilter === pill.id
                        ? "bg-amber-400 text-black"
                        : "bg-white/[0.04] text-zinc-400 hover:text-white"
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="pb-2.5 mb-2 border-b border-white/10 flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                Authorized Direct Line
              </span>
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
            </div>
          )}

          <div className="flex-1 overflow-y-auto space-y-2 pt-2 pr-0.5">
            {filteredThreads.length > 0 ? (
              filteredThreads.map((t) => {
                const other = isMeFounder ? t.counterpart : t.founder;
                const selected = t.id === activeThreadId;
                const unread = unreadByThread[t.id] || 0;
                const displayName = other?.display_name || "Mumcy Imisi";
                const initials = displayName.slice(0, 2).toUpperCase();

                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setActiveThreadId(t.id);
                      setMobileShowChat(true);
                    }}
                    className={`w-full text-left rounded-xl p-3 border transition cursor-pointer ${
                      selected
                        ? "border-amber-400/55 bg-amber-400/15 shadow-sm"
                        : unread > 0
                        ? "border-amber-400/35 bg-amber-400/[0.07] hover:border-amber-400/50"
                        : "border-white/5 bg-black/35 hover:border-white/15"
                    }`}
                  >
                    <div className="flex items-start gap-2.5">
                      <div className="h-9 w-9 shrink-0 rounded-xl overflow-hidden border border-amber-400/40 bg-zinc-900 flex items-center justify-center text-xs font-black text-amber-300">
                        {other?.avatar_url ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={other.avatar_url}
                            alt={displayName}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          initials
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="text-xs font-extrabold text-white truncate">
                            {displayName}
                          </span>
                          <span className="text-[10px] text-zinc-500 shrink-0 tabular-nums">
                            {formatShortTime(t.last_message_at)}
                          </span>
                        </div>

                        <div className="mt-0.5 flex items-center justify-between gap-2">
                          {other ? (
                            <span
                              className={`inline-block rounded-full border px-2 py-0.2 text-[8px] font-bold ${
                                ROLE_META[other.role].badgeClass
                              }`}
                            >
                              {ROLE_META[other.role].shortBadge}
                            </span>
                          ) : (
                            <span />
                          )}
                          {unread > 0 && (
                            <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-amber-400 px-1.5 text-[10px] font-black text-black tabular-nums">
                              {unread}
                            </span>
                          )}
                        </div>

                        <p
                          className={`mt-1.5 text-[11px] truncate ${
                            unread > 0
                              ? "font-bold text-amber-100"
                              : "text-zinc-400"
                          }`}
                        >
                          {t.last_message_preview ||
                            t.subject ||
                            "Tap to send a message"}
                        </p>
                      </div>
                    </div>
                  </button>
                );
              })
            ) : !isMeFounder && founderProfile ? (
              <button
                type="button"
                onClick={() => setMobileShowChat(true)}
                className="w-full text-left rounded-xl p-3.5 border border-amber-400/40 bg-amber-400/10 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-white">
                    {founderProfile.display_name}
                  </span>
                  <span className="rounded-full border border-amber-400/40 bg-amber-500/20 px-2 py-0.5 text-[8px] font-bold text-amber-200">
                    FOUNDER
                  </span>
                </div>
                <p className="mt-1 text-[11px] text-zinc-300">
                  Ready — send your first message on the right to open your
                  direct channel.
                </p>
              </button>
            ) : (
              <div className="rounded-xl border border-white/5 bg-black/25 p-4 text-center text-xs text-zinc-500">
                {roleFilter === "unread"
                  ? "All caught up — zero unread threads."
                  : "No matching active threads yet."}
              </div>
            )}

            {isMeFounder && unstartedCounterparts.length > 0 && (
              <div className="pt-3 mt-2 border-t border-white/10 space-y-1.5">
                <div className="px-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                  Start New Channel ({unstartedCounterparts.length})
                </div>
                {unstartedCounterparts.map((person) => (
                  <button
                    key={person.id}
                    type="button"
                    disabled={creatingThread}
                    onClick={() => void ensureThreadWith(person.id)}
                    className="w-full flex items-center justify-between gap-2 rounded-xl border border-white/5 bg-white/[0.03] hover:bg-white/10 hover:border-amber-400/30 px-2.5 py-2 text-xs transition cursor-pointer disabled:opacity-50"
                  >
                    <div className="min-w-0 text-left">
                      <div className="truncate font-bold text-zinc-100">
                        {person.display_name}
                      </div>
                      <div className="truncate text-[10px] text-zinc-500">
                        @{person.username}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[8px] font-bold ${
                        ROLE_META[person.role].badgeClass
                      }`}
                    >
                      {ROLE_META[person.role].shortBadge}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="pt-2.5 mt-2 border-t border-white/10 text-[10px] text-zinc-500 flex items-center justify-between">
            <span>Strict 1-on-1 Founder Policy</span>
            <span className="text-emerald-400 font-semibold">RLS Enforced</span>
          </div>
        </div>

        {/* Right Conversation Pane */}
        <div
          className={`lg:col-span-8 trc-card rounded-2xl flex-col overflow-hidden h-[580px] lg:h-full ${
            mobileShowChat ? "flex" : "hidden lg:flex"
          }`}
        >
          {canComposeNow ? (
            <>
              {/* Active Conversation Header */}
              <div className="px-4 py-3 border-b border-white/10 bg-black/30 flex items-center justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <button
                    type="button"
                    onClick={() => setMobileShowChat(false)}
                    className="lg:hidden rounded-xl border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-bold text-zinc-200 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <ArrowLeft className="h-3.5 w-3.5" />
                    <span>Inbox</span>
                    {totalUnread > 0 && (
                      <span className="rounded-full bg-amber-400 px-1.5 text-[9px] font-black text-black">
                        {totalUnread}
                      </span>
                    )}
                  </button>

                  <div className="h-9 w-9 shrink-0 rounded-xl overflow-hidden border border-amber-400/45 bg-zinc-900 flex items-center justify-center text-xs font-black text-amber-300">
                    {activePartnerProfile?.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={activePartnerProfile.avatar_url}
                        alt={activePartnerProfile.display_name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      (activePartnerProfile?.display_name || "MI")
                        .slice(0, 2)
                        .toUpperCase()
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold text-white truncate">
                        {activePartnerProfile?.display_name || "Mumcy Imisi"}
                      </span>
                      {activePartnerProfile && (
                        <span
                          className={`shrink-0 rounded-full border px-2 py-0.5 text-[9px] font-bold ${
                            ROLE_META[activePartnerProfile.role].badgeClass
                          }`}
                        >
                          {ROLE_META[activePartnerProfile.role].shortBadge}
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-zinc-400 truncate">
                      {activePartnerProfile
                        ? `@${activePartnerProfile.username} · Private Leadership & Sponsor Channel`
                        : "Private Leadership & Sponsor Direct Line"}
                    </div>
                  </div>
                </div>

                {activePartnerProfile && (
                  <Link
                    href={`/profile/${activePartnerProfile.username}`}
                    className="hidden sm:inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-zinc-200 hover:border-amber-400/40 hover:text-amber-200 transition shrink-0"
                  >
                    <span>Profile</span>
                    <ExternalLink className="h-3 w-3" />
                  </Link>
                )}
              </div>

              {/* Message Stream */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {loadingMessages ? (
                  <div className="h-full flex items-center justify-center text-xs text-zinc-400 gap-2">
                    <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
                    <span>Loading encrypted conversation...</span>
                  </div>
                ) : messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center max-w-md mx-auto px-4 space-y-4">
                    <div className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-3 text-amber-300">
                      <Sparkles className="h-6 w-6" />
                    </div>
                    <div>
                      <div className="text-sm font-extrabold text-white">
                        Direct Channel Ready
                      </div>
                      <p className="mt-1 text-xs text-zinc-400 leading-relaxed">
                        Messages here are visible strictly to{" "}
                        <strong className="text-zinc-200">
                          {currentUser.display_name}
                        </strong>{" "}
                        and{" "}
                        <strong className="text-amber-300">
                          {activePartnerProfile?.display_name || "Mumcy Imisi"}
                        </strong>
                        . Tap a quick note below or write your own message.
                      </p>
                    </div>
                    <div className="w-full space-y-1.5">
                      {quickStarters.map((starter) => (
                        <button
                          key={starter}
                          type="button"
                          disabled={sending || creatingThread}
                          onClick={() => void handleSendMessage(undefined, starter)}
                          className="w-full text-left rounded-xl border border-white/10 bg-white/[0.04] hover:border-amber-400/40 hover:bg-amber-400/10 px-3.5 py-2 text-[11px] text-zinc-200 transition cursor-pointer disabled:opacity-50"
                        >
                          “{starter}”
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  messages.map((m, idx) => {
                    const mine = m.sender_id === currentUser.id;
                    const prevMsg = idx > 0 ? messages[idx - 1] : null;
                    const dayLabel = formatDayHeading(m.created_at);
                    const prevDayLabel = prevMsg
                      ? formatDayHeading(prevMsg.created_at)
                      : null;
                    const showDayDivider = dayLabel && dayLabel !== prevDayLabel;

                    return (
                      <div key={m.id} className="space-y-2">
                        {showDayDivider && (
                          <div className="flex justify-center py-1">
                            <span className="rounded-full border border-white/10 bg-black/50 px-3 py-0.5 text-[10px] font-bold text-zinc-400">
                              {dayLabel}
                            </span>
                          </div>
                        )}
                        <div
                          className={`flex ${
                            mine ? "justify-end" : "justify-start"
                          }`}
                        >
                          <div
                            className={`max-w-[82%] sm:max-w-[74%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed shadow-sm ${
                              mine
                                ? "bg-amber-400 text-black font-semibold rounded-br-md"
                                : "bg-white/[0.08] text-zinc-100 border border-white/10 rounded-bl-md"
                            }`}
                          >
                            <p className="whitespace-pre-wrap break-words">
                              {m.body}
                            </p>
                            <div
                              className={`mt-1 flex items-center justify-end gap-1 text-[10px] tabular-nums ${
                                mine ? "text-black/70" : "text-zinc-400"
                              }`}
                            >
                              <span>{formatShortTime(m.created_at)}</span>
                              {mine &&
                                (m.is_read ? (
                                  <span
                                    title="Read"
                                    className="inline-flex items-center gap-0.5 font-extrabold text-emerald-950"
                                  >
                                    <CheckCheck className="h-3.5 w-3.5" />
                                    <span>Read</span>
                                  </span>
                                ) : (
                                  <span
                                    title="Sent"
                                    className="inline-flex items-center gap-0.5"
                                  >
                                    <Check className="h-3 w-3" />
                                    <span>Sent</span>
                                  </span>
                                ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={endRef} />
              </div>

              {/* Composer */}
              <form
                onSubmit={(e) => void handleSendMessage(e)}
                className="p-3 border-t border-white/10 bg-black/35 space-y-1.5"
              >
                <div className="flex items-end gap-2">
                  <textarea
                    rows={1}
                    maxLength={MAX_DM_LENGTH}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                    onKeyDown={handleKeyDown}
                    placeholder={`Message ${
                      activePartnerProfile?.display_name || "Mumcy Imisi"
                    }... (Enter to send, Shift+Enter for new line)`}
                    className="flex-1 max-h-32 min-h-[42px] resize-y rounded-xl border border-white/15 bg-black/65 px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={sending || creatingThread || !text.trim()}
                    aria-label="Send message"
                    className="trc-gold-btn h-[42px] shrink-0 rounded-xl px-4 text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {sending || creatingThread ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                    <span className="hidden sm:inline font-extrabold">Send</span>
                  </button>
                </div>
                {text.length > 750 && (
                  <div className="text-right text-[10px] text-zinc-400 tabular-nums">
                    {text.length} / {MAX_DM_LENGTH}
                  </div>
                )}
              </form>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center space-y-2">
              <MessageSquareLock className="h-8 w-8 text-amber-300/70" />
              <div className="text-sm font-extrabold text-white">
                Select a Leadership or Partner Channel
              </div>
              <p className="max-w-sm text-xs text-zinc-400">
                Choose an existing conversation or click any Chief Moderator,
                Moderator, Gifter, Partner, or Affiliate on the left to start a
                protected 1-on-1 thread.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
