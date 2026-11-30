"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Check,
  CheckCheck,
  ExternalLink,
  Globe2,
  HeartHandshake,
  Loader2,
  Lock,
  MessageSquareLock,
  Radio,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { ClanRole, DmMessage, DmThread, Profile } from "@/types/database";
import { ROLE_META } from "@/lib/clan-config";

const MAX_DM_LENGTH = 1000;

export interface DmDirectoryContact {
  profile: Profile;
  channelTag: string;
  category:
    | "founder"
    | "staff"
    | "gifter"
    | "partner"
    | "affiliate"
    | "community_mod"
    | "community_member";
  affiliateId: string | null;
}

type InboxFilter =
  | "all"
  | "unread"
  | "staff"
  | "affiliate"
  | "community"
  | "gifter"
  | "partner";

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
    case "affiliate":
      return [
        "Hello! Checking in from our TRC Affiliate Community Hub.",
        "Sharing our upcoming Box Game & Follow-for-Follow schedule.",
        "Welcome to our Affiliate Community — glad to have you with us!",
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
    case "chief_moderator":
    case "moderator":
      return [
        "Moderator Desk: Standing by to coordinate LIVE & Box Game support.",
        "Checking in on verification / Affiliate schedule updates.",
      ];
    default:
      return [
        "Hello! Subscribed Community Member checking in!",
        "Excited to join the upcoming Box Game / Follow-for-Follow session.",
      ];
  }
}

export function DirectMessagesClient({
  currentUser,
  canUseDirectMessages,
  directoryContacts,
  initialThreads,
  initialActiveThreadId,
  initialMessages,
  initialUnreadByThread,
  preselectedPartnerId,
  preselectedAffiliateId,
}: {
  currentUser: Profile | null;
  canUseDirectMessages: boolean;
  directoryContacts: DmDirectoryContact[];
  initialThreads: DmThread[];
  initialActiveThreadId: string | null;
  initialMessages: DmMessage[];
  initialUnreadByThread: Record<string, number>;
  preselectedPartnerId?: string;
  preselectedAffiliateId?: string;
}) {
  const router = useRouter();

  const [threads, setThreads] = useState<DmThread[]>(() =>
    sortThreadsDesc(initialThreads)
  );
  const [activeThreadId, setActiveThreadId] = useState<string | null>(
    initialActiveThreadId ?? initialThreads[0]?.id ?? null
  );
  const [pendingContact, setPendingContact] =
    useState<DmDirectoryContact | null>(() => {
      if (initialThreads.length === 0 && directoryContacts.length === 1) {
        return directoryContacts[0];
      }
      return null;
    });
  const [messages, setMessages] = useState<DmMessage[]>(initialMessages);
  const [unreadByThread, setUnreadByThread] = useState<Record<string, number>>(
    initialUnreadByThread
  );
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [creatingThread, setCreatingThread] = useState(false);
  const [sending, setSending] = useState(false);
  const [text, setText] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [error, setError] = useState<string | null>(null);
  const [realtimeReady, setRealtimeReady] = useState(false);
  const [mobileShowChat, setMobileShowChat] = useState<boolean>(() =>
    Boolean(
      preselectedPartnerId ||
        (initialThreads.length === 1 && directoryContacts.length <= 1)
    )
  );

  const endRef = useRef<HTMLDivElement | null>(null);
  const activeThreadIdRef = useRef<string | null>(activeThreadId);
  const initialPreloadedThreadRef = useRef<string | null>(initialActiveThreadId);
  const threadsRef = useRef<DmThread[]>(threads);

  activeThreadIdRef.current = activeThreadId;
  threadsRef.current = threads;

  const contactByUserId = useMemo(() => {
    const m = new Map<string, DmDirectoryContact>();
    for (const c of directoryContacts) m.set(c.profile.id, c);
    return m;
  }, [directoryContacts]);

  const totalUnread = useMemo(
    () => Object.values(unreadByThread).reduce((sum, n) => sum + (n || 0), 0),
    [unreadByThread]
  );

  useEffect(() => {
    if (typeof window !== "undefined") {
      window.dispatchEvent(
        new CustomEvent("trc:dm-unread-sync", {
          detail: { count: totalUnread },
        })
      );
    }
  }, [totalUnread]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, activeThreadId]);

  const getOtherParticipant = useCallback(
    (t: DmThread): Profile | undefined => {
      if (!currentUser) return t.counterpart ?? t.founder;
      return t.founder_id === currentUser.id ? t.counterpart : t.founder;
    },
    [currentUser]
  );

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

  const selectSpec =
    "*, founder:profiles!dm_threads_founder_id_fkey(*), counterpart:profiles!dm_threads_counterpart_id_fkey(*), affiliate:affiliate_communities(id, slug, community_name)";

  const fetchSingleThread = useCallback(async (threadId: string) => {
    const supabase = createClient();
    const { data } = await supabase
      .from("dm_threads")
      .select(selectSpec)
      .eq("id", threadId)
      .maybeSingle();
    return (data as DmThread | null) ?? null;
  }, []);

  const ensureThreadWith = useCallback(
    async (
      otherUserId: string,
      explicitAffiliateId?: string | null
    ): Promise<DmThread | null> => {
      if (!currentUser) return null;
      setError(null);

      if (otherUserId === currentUser.id) {
        setError("Cannot open a direct message channel with yourself.");
        return null;
      }

      const localMatch = threadsRef.current.find(
        (t) =>
          (t.founder_id === currentUser.id &&
            t.counterpart_id === otherUserId) ||
          (t.founder_id === otherUserId && t.counterpart_id === currentUser.id)
      );
      if (localMatch) {
        setPendingContact(null);
        setActiveThreadId(localMatch.id);
        setMobileShowChat(true);
        return localMatch;
      }

      const dirEntry = contactByUserId.get(otherUserId);
      const resolvedAffiliateId =
        explicitAffiliateId ?? dirEntry?.affiliateId ?? null;

      setCreatingThread(true);
      try {
        const supabase = createClient();
        const pairFilter = `and(founder_id.eq.${currentUser.id},counterpart_id.eq.${otherUserId}),and(founder_id.eq.${otherUserId},counterpart_id.eq.${currentUser.id})`;

        const { data: existingRow } = await supabase
          .from("dm_threads")
          .select(selectSpec)
          .or(pairFilter)
          .maybeSingle();

        if (existingRow) {
          const found = existingRow as DmThread;
          setThreads((prev) =>
            sortThreadsDesc(
              prev.some((t) => t.id === found.id) ? prev : [found, ...prev]
            )
          );
          setPendingContact(null);
          setActiveThreadId(found.id);
          setMobileShowChat(true);
          return found;
        }

        const { data: createdRow, error: insertErr } = await supabase
          .from("dm_threads")
          .insert({
            founder_id: currentUser.id,
            counterpart_id: otherUserId,
            affiliate_id: resolvedAffiliateId,
            subject: dirEntry?.channelTag || "Direct Channel",
          })
          .select(selectSpec)
          .single();

        if (insertErr) {
          if (insertErr.code === "23505") {
            const { data: retryRow } = await supabase
              .from("dm_threads")
              .select(selectSpec)
              .or(pairFilter)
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
              setPendingContact(null);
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
        setPendingContact(null);
        setActiveThreadId(created.id);
        setMobileShowChat(true);
        return created;
      } finally {
        setCreatingThread(false);
      }
    },
    [currentUser, contactByUserId]
  );

  // Open ?partner=<uuid> deep link on arrival
  useEffect(() => {
    if (!canUseDirectMessages || !currentUser || !preselectedPartnerId) return;
    if (preselectedPartnerId === currentUser.id) return;
    void ensureThreadWith(preselectedPartnerId, preselectedAffiliateId ?? null);
  }, [
    canUseDirectMessages,
    currentUser,
    preselectedPartnerId,
    preselectedAffiliateId,
    ensureThreadWith,
  ]);

  // Load messages when activeThreadId changes + mark incoming messages read
  useEffect(() => {
    if (!canUseDirectMessages || !currentUser || !activeThreadId) {
      if (!activeThreadId) setMessages([]);
      return;
    }

    let cancelled = false;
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
  }, [canUseDirectMessages, currentUser, activeThreadId, markThreadRead]);

  // Persistent realtime subscription for both dm_threads and dm_messages
  useEffect(() => {
    if (!canUseDirectMessages || !currentUser) return;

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
  }, [canUseDirectMessages, currentUser, fetchSingleThread, markThreadRead]);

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

      if (!targetThreadId && pendingContact) {
        const ensured = await ensureThreadWith(
          pendingContact.profile.id,
          pendingContact.affiliateId
        );
        if (!ensured) return;
        targetThreadId = ensured.id;
      }

      if (!targetThreadId) {
        setError("Select an authorized channel on the left first.");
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

  const filteredThreads = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return threads.filter((t) => {
      const other = getOtherParticipant(t);
      const unread = unreadByThread[t.id] || 0;

      if (filter === "unread" && unread === 0) return false;
      if (
        filter === "staff" &&
        other &&
        !["mumcy_imisi", "chief_moderator", "moderator"].includes(other.role)
      ) {
        return false;
      }
      if (filter === "affiliate" && other?.role !== "affiliate") return false;
      if (filter === "community" && !t.affiliate_id) return false;
      if (filter === "gifter" && other?.role !== "gifter") return false;
      if (filter === "partner" && other?.role !== "partner") return false;

      if (!q) return true;
      const hay = [
        other?.display_name,
        other?.username,
        other?.tiktok_handle,
        other ? ROLE_META[other.role].label : "",
        t.affiliate?.community_name,
        t.last_message_preview,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [threads, getOtherParticipant, unreadByThread, filter, searchQuery]);

  const unstartedContacts = useMemo(() => {
    const connectedIds = new Set<string>();
    for (const t of threads) {
      const other = getOtherParticipant(t);
      if (other) connectedIds.add(other.id);
    }
    const q = searchQuery.trim().toLowerCase();
    return directoryContacts.filter((c) => {
      if (connectedIds.has(c.profile.id)) return false;
      if (filter === "unread") return false;
      if (
        filter === "staff" &&
        !["founder", "staff"].includes(c.category)
      ) {
        return false;
      }
      if (filter === "affiliate" && c.category !== "affiliate") return false;
      if (
        filter === "community" &&
        !["community_mod", "community_member"].includes(c.category) &&
        !c.affiliateId
      ) {
        return false;
      }
      if (filter === "gifter" && c.category !== "gifter") return false;
      if (filter === "partner" && c.category !== "partner") return false;

      if (!q) return true;
      return [
        c.profile.display_name,
        c.profile.username,
        c.profile.tiktok_handle,
        c.channelTag,
        ROLE_META[c.profile.role].label,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [threads, getOtherParticipant, directoryContacts, filter, searchQuery]);

  if (!currentUser) {
    return (
      <div className="trc-card-glow rounded-3xl p-8 text-center max-w-lg mx-auto">
        <MessageSquareLock className="h-10 w-10 text-amber-300 mx-auto mb-3" />
        <h1 className="text-xl font-black text-white">
          Protected Direct Messaging
        </h1>
        <p className="mt-2 text-xs text-zinc-400 leading-relaxed">
          Sign in to message authorized TRC Leadership, Affiliate Staff, or the
          Affiliate Community you have subscribed to.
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

  if (!canUseDirectMessages) {
    return (
      <div className="trc-card-glow rounded-3xl p-8 max-w-xl mx-auto space-y-4">
        <div className="flex items-center gap-3">
          <div className="rounded-2xl bg-amber-400/15 border border-amber-400/35 p-3 text-amber-300">
            <Lock className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-white">
              Protected Direct Messaging Policy
            </h1>
            <p className="text-xs text-zinc-400">
              Structured Leadership &amp; Subscribed Affiliate Community Inbox
            </p>
          </div>
        </div>
        <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
          To keep The Remnant Clan spam-free:
        </p>
        <ul className="space-y-1.5 text-xs text-zinc-300 list-disc pl-5">
          <li>
            <strong className="text-amber-300">Mumcy Imisi&apos;s Inbox</strong>{" "}
            is reserved for Chief Moderators, Moderators, Official Gifters,
            Sponsors/Partners, and Approved Affiliates.
          </li>
          <li>
            <strong className="text-sky-300">
              Affiliate Community Members
            </strong>{" "}
            can unlock Direct Messaging with an Affiliate Host and their
            Community Moderators by completing their profile and subscribing to
            any Affiliate Community Hub!
          </li>
        </ul>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2">
          <Link
            href="/affiliates"
            className="trc-gold-btn flex items-center justify-center gap-1.5 rounded-xl py-3 text-xs"
          >
            <Globe2 className="h-4 w-4" /> Explore Affiliates
          </Link>
          <Link
            href="/live"
            className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 py-3 text-xs font-bold text-white hover:border-amber-400/40"
          >
            <Radio className="h-4 w-4 text-rose-400" /> LIVE Chat
          </Link>
          <Link
            href="/help"
            className="flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/5 py-3 text-xs font-bold text-white hover:border-amber-400/40"
          >
            <HeartHandshake className="h-4 w-4 text-amber-300" /> Help Desk
          </Link>
        </div>
      </div>
    );
  }

  const activeThread = threads.find((t) => t.id === activeThreadId) ?? null;
  const activePartnerProfile: Profile | null = activeThread
    ? getOtherParticipant(activeThread) ?? null
    : pendingContact?.profile ?? null;
  const activeChannelSubtitle = activeThread?.affiliate?.community_name
    ? `${activeThread.affiliate.community_name} · Community Direct Channel`
    : pendingContact?.channelTag ||
      activeThread?.subject ||
      "Protected 1-on-1 Direct Channel";

  const canComposeNow = Boolean(activeThread || pendingContact);
  const quickStarters = getQuickStarters(currentUser.role);

  const filterPills: { id: InboxFilter; label: string; show: boolean }[] = [
    { id: "all", label: `All (${threads.length})`, show: true },
    {
      id: "unread",
      label: totalUnread > 0 ? `Unread (${totalUnread})` : "Unread",
      show: true,
    },
    {
      id: "staff",
      label: "HQ Staff",
      show: ["mumcy_imisi", "chief_moderator", "moderator", "affiliate"].includes(
        currentUser.role
      ),
    },
    {
      id: "affiliate",
      label: "Affiliates",
      show:
        ["mumcy_imisi", "chief_moderator", "moderator"].includes(
          currentUser.role
        ) || directoryContacts.some((c) => c.category === "affiliate"),
    },
    {
      id: "community",
      label: "My Community",
      show:
        currentUser.role === "affiliate" ||
        directoryContacts.some(
          (c) =>
            c.category === "community_mod" ||
            c.category === "community_member" ||
            Boolean(c.affiliateId)
        ),
    },
    {
      id: "gifter",
      label: "Gifters",
      show: currentUser.role === "mumcy_imisi",
    },
    {
      id: "partner",
      label: "Partners",
      show: currentUser.role === "mumcy_imisi",
    },
  ];

  const inboxHeading =
    currentUser.role === "mumcy_imisi"
      ? "Mumcy Imisi — Leadership, Gifters, Partners & Affiliates Inbox"
      : currentUser.role === "affiliate"
      ? "Affiliate Host Inbox — Mumcy Imisi, TRC Mods & Your Community"
      : currentUser.role === "chief_moderator" ||
        currentUser.role === "moderator"
      ? "Moderation Inbox — Mumcy Imisi & Approved Affiliates"
      : currentUser.role === "gifter" || currentUser.role === "partner"
      ? "Direct Line with Mumcy Imisi"
      : "Affiliate Community Direct Inbox";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300 flex flex-wrap items-center gap-2">
            <MessageSquareLock className="h-3.5 w-3.5" />
            <span>RLS-Protected Direct Messaging</span>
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
            {currentUser.role === "affiliate" && (
              <span className="rounded-full border border-sky-400/35 bg-sky-500/10 px-2 py-0.5 text-[9px] font-bold tracking-normal text-sky-200">
                Gifters &amp; Sponsors Protected
              </span>
            )}
          </div>
          <h1 className="mt-0.5 text-xl sm:text-2xl font-black text-white">
            {inboxHeading}
          </h1>
        </div>

        {totalUnread > 0 && (
          <span className="rounded-full border border-amber-400/45 bg-amber-400/15 px-3 py-1 text-[11px] font-extrabold text-amber-200 tabular-nums">
            {totalUnread} unread
          </span>
        )}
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
        {/* Left Inbox & Authorized Contacts Directory */}
        <div
          className={`lg:col-span-4 trc-card rounded-2xl p-3.5 flex-col overflow-hidden h-[560px] lg:h-full ${
            mobileShowChat ? "hidden lg:flex" : "flex"
          }`}
        >
          <div className="space-y-2.5 pb-3 border-b border-white/10">
            <div className="relative">
              <Search className="h-3.5 w-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, @handle, community..."
                className="w-full rounded-xl border border-white/10 bg-black/50 pl-8 pr-3 py-2 text-xs text-white placeholder:text-zinc-500 focus:border-amber-400/50 focus:outline-none"
              />
            </div>

            <div className="flex items-center gap-1 overflow-x-auto no-scrollbar pb-0.5">
              {filterPills
                .filter((p) => p.show)
                .map((pill) => (
                  <button
                    key={pill.id}
                    type="button"
                    onClick={() => setFilter(pill.id)}
                    className={`shrink-0 rounded-lg px-2.5 py-1 text-[10px] font-extrabold transition cursor-pointer ${
                      filter === pill.id
                        ? "bg-amber-400 text-black"
                        : "bg-white/[0.04] text-zinc-400 hover:text-white"
                    }`}
                  >
                    {pill.label}
                  </button>
                ))}
            </div>
          </div>

          <div className="flex-1 overflow-y-auto space-y-2 pt-2 pr-0.5">
            {filteredThreads.length > 0 ? (
              filteredThreads.map((t) => {
                const other = getOtherParticipant(t);
                const selected = t.id === activeThreadId;
                const unread = unreadByThread[t.id] || 0;
                const displayName = other?.display_name || "Authorized Contact";
                const initials = displayName.slice(0, 2).toUpperCase();

                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setPendingContact(null);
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

                        <div className="mt-0.5 flex items-center justify-between gap-1.5">
                          <div className="flex items-center gap-1 min-w-0">
                            {other && (
                              <span
                                className={`shrink-0 rounded-full border px-2 py-0.2 text-[8px] font-bold ${
                                  ROLE_META[other.role].badgeClass
                                }`}
                              >
                                {ROLE_META[other.role].shortBadge}
                              </span>
                            )}
                            {t.affiliate?.community_name && (
                              <span className="truncate rounded-full border border-indigo-400/35 bg-indigo-500/15 px-1.5 py-0.2 text-[8px] font-bold text-indigo-200">
                                {t.affiliate.community_name}
                              </span>
                            )}
                          </div>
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
            ) : (
              <div className="rounded-xl border border-white/5 bg-black/25 p-3.5 text-center text-xs text-zinc-500">
                {filter === "unread"
                  ? "All caught up — zero unread threads."
                  : "No active threads yet — select a contact below to start."}
              </div>
            )}

            {unstartedContacts.length > 0 && (
              <div className="pt-3 mt-2 border-t border-white/10 space-y-1.5">
                <div className="px-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-300">
                  Authorized Contacts ({unstartedContacts.length})
                </div>
                {unstartedContacts.map((entry) => (
                  <button
                    key={`${entry.profile.id}-${entry.affiliateId ?? "hq"}`}
                    type="button"
                    disabled={creatingThread}
                    onClick={() =>
                      void ensureThreadWith(entry.profile.id, entry.affiliateId)
                    }
                    className="w-full flex items-center justify-between gap-2 rounded-xl border border-white/5 bg-white/[0.03] hover:bg-white/10 hover:border-amber-400/30 px-2.5 py-2 text-xs transition cursor-pointer disabled:opacity-50"
                  >
                    <div className="min-w-0 text-left">
                      <div className="truncate font-bold text-zinc-100">
                        {entry.profile.display_name}
                      </div>
                      <div className="truncate text-[10px] text-zinc-400">
                        @{entry.profile.username} · {entry.channelTag}
                      </div>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-2 py-0.5 text-[8px] font-bold ${
                        ROLE_META[entry.profile.role].badgeClass
                      }`}
                    >
                      {ROLE_META[entry.profile.role].shortBadge}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="pt-2.5 mt-2 border-t border-white/10 text-[10px] text-zinc-500 flex items-center justify-between">
            <span className="inline-flex items-center gap-1">
              <ShieldCheck className="h-3 w-3 text-emerald-400" />
              Role-Scoped Channels
            </span>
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
                      (activePartnerProfile?.display_name || "DM")
                        .slice(0, 2)
                        .toUpperCase()
                    )}
                  </div>

                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-extrabold text-white truncate">
                        {activePartnerProfile?.display_name || "Direct Channel"}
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
                        ? `@${activePartnerProfile.username} · ${activeChannelSubtitle}`
                        : activeChannelSubtitle}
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

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {loadingMessages ? (
                  <div className="h-full flex items-center justify-center text-xs text-zinc-400 gap-2">
                    <Loader2 className="h-4 w-4 animate-spin text-amber-300" />
                    <span>Loading conversation...</span>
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
                        Private 1-on-1 line between{" "}
                        <strong className="text-zinc-200">
                          {currentUser.display_name}
                        </strong>{" "}
                        and{" "}
                        <strong className="text-amber-300">
                          {activePartnerProfile?.display_name || "your contact"}
                        </strong>
                        .
                      </p>
                    </div>
                    <div className="w-full space-y-1.5">
                      {quickStarters.map((starter) => (
                        <button
                          key={starter}
                          type="button"
                          disabled={sending || creatingThread}
                          onClick={() =>
                            void handleSendMessage(undefined, starter)
                          }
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
                      activePartnerProfile?.display_name || "contact"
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
                Select an Authorized Channel
              </div>
              <p className="max-w-sm text-xs text-zinc-400">
                Choose an active thread or click any authorized contact on the
                left to start messaging.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
