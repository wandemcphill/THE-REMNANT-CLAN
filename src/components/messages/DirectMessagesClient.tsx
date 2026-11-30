"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { MessageSquareLock, Send, Lock, HeartHandshake, Radio } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { Profile } from "@/types/database";
import { canDirectMessageFounder, ROLE_META } from "@/lib/clan-config";

interface ThreadItem {
  id: string;
  founder_id: string;
  counterpart_id: string;
  subject: string | null;
  last_message_preview: string | null;
  last_message_at: string;
  founder?: Profile;
  counterpart?: Profile;
}

interface DmMsg {
  id: string;
  thread_id: string;
  sender_id: string;
  body: string;
  created_at: string;
}

export function DirectMessagesClient({
  currentUser,
  founderProfile,
  eligibleCounterparts,
  initialThreads,
  preselectedPartnerId,
}: {
  currentUser: Profile | null;
  founderProfile: Profile | null;
  eligibleCounterparts: Profile[];
  initialThreads: ThreadItem[];
  preselectedPartnerId?: string;
}) {
  const [threads, setThreads] = useState<ThreadItem[]>(initialThreads);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(
    initialThreads[0]?.id || null
  );
  const [messages, setMessages] = useState<DmMsg[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages, activeThreadId]);

  const eligible = currentUser && canDirectMessageFounder(currentUser.role);

  useEffect(() => {
    if (!eligible || !currentUser || !founderProfile || !preselectedPartnerId) return;
    openOrCreateThreadWith(preselectedPartnerId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preselectedPartnerId]);

  useEffect(() => {
    if (!activeThreadId) return;
    const supabase = createClient();

    supabase
      .from("dm_messages")
      .select("*")
      .eq("thread_id", activeThreadId)
      .order("created_at", { ascending: true })
      .then(({ data }) => setMessages((data || []) as DmMsg[]));

    const channel = supabase
      .channel(`dm-${activeThreadId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "dm_messages",
          filter: `thread_id=eq.${activeThreadId}`,
        },
        (payload) => {
          const msg = payload.new as DmMsg;
          setMessages((prev) =>
            prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
          );
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [activeThreadId]);

  async function openOrCreateThreadWith(otherUserId: string) {
    if (!currentUser || !founderProfile) return;
    setError(null);
    const isMeFounder = currentUser.role === "mumcy_imisi";
    const founderId = isMeFounder ? currentUser.id : founderProfile.id;
    const counterpartId = isMeFounder ? otherUserId : currentUser.id;

    const existing = threads.find(
      (t) => t.founder_id === founderId && t.counterpart_id === counterpartId
    );
    if (existing) {
      setActiveThreadId(existing.id);
      return;
    }

    const supabase = createClient();
    const { data, error: err } = await supabase
      .from("dm_threads")
      .insert({
        founder_id: founderId,
        counterpart_id: counterpartId,
        subject: "Direct Leadership Channel",
      })
      .select(
        "*, founder:profiles!dm_threads_founder_id_fkey(*), counterpart:profiles!dm_threads_counterpart_id_fkey(*)"
      )
      .single();

    if (err) {
      setError(err.message);
      return;
    }

    const created = data as ThreadItem;
    setThreads((prev) => [created, ...prev]);
    setActiveThreadId(created.id);
  }

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!currentUser || !activeThreadId || !text.trim()) return;
    const supabase = createClient();
    const body = text.trim();
    setText("");

    const { data, error: err } = await supabase
      .from("dm_messages")
      .insert({
        thread_id: activeThreadId,
        sender_id: currentUser.id,
        body,
      })
      .select("*")
      .single();

    if (err) {
      setError(err.message);
      return;
    }
    if (data) {
      setMessages((prev) =>
        prev.some((m) => m.id === data.id) ? prev : [...prev, data as DmMsg]
      );
    }
  }

  if (!currentUser) {
    return (
      <div className="trc-card-glow rounded-3xl p-8 text-center max-w-lg mx-auto">
        <MessageSquareLock className="h-10 w-10 text-amber-300 mx-auto mb-3" />
        <h1 className="text-xl font-black text-white">Leadership Direct Messaging</h1>
        <p className="mt-2 text-xs text-zinc-400">
          Sign in with an authorized Chief Moderator, Moderator, Gifter, Partner, or Affiliate account to message Mumcy Imisi directly.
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
          To keep The Remnant Clan safe, spam-free, and focused, private 1-on-1 Direct Messages are strictly reserved between{" "}
          <strong className="text-amber-300">Mumcy Imisi</strong> and official{" "}
          <strong className="text-white">
            Chief Moderators, Moderators, Gifters, Sponsors/Partners, and Affiliate Owners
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

  const activeThread = threads.find((t) => t.id === activeThreadId);
  const isMeFounder = currentUser.role === "mumcy_imisi";

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300 flex items-center gap-1.5">
            <MessageSquareLock className="h-3.5 w-3.5" /> Encrypted RLS-Protected Inbox
          </div>
          <h1 className="text-2xl font-black text-white">
            {isMeFounder
              ? "Mumcy Imisi — Leadership, Gifters & Partners Inbox"
              : "Direct Channel with Mumcy Imisi"}
          </h1>
        </div>

        {!isMeFounder && founderProfile && threads.length === 0 && (
          <button
            type="button"
            onClick={() => openOrCreateThreadWith(founderProfile.id)}
            className="trc-gold-btn rounded-xl px-4 py-2.5 text-xs cursor-pointer"
          >
            Start Direct Thread with Mumcy Imisi
          </button>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 h-[560px]">
        {/* Left Thread List */}
        <div className="lg:col-span-4 trc-card rounded-2xl p-4 flex flex-col overflow-y-auto space-y-2">
          <div className="text-[11px] font-bold uppercase text-zinc-400 mb-1">
            Connected Channels
          </div>

          {threads.map((t) => {
            const other = isMeFounder ? t.counterpart : t.founder;
            const selected = t.id === activeThreadId;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setActiveThreadId(t.id)}
                className={`w-full text-left rounded-xl p-3 border transition cursor-pointer ${
                  selected
                    ? "border-amber-400/50 bg-amber-400/15"
                    : "border-white/5 bg-black/35 hover:border-white/15"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-extrabold text-white truncate">
                    {other?.display_name || "Mumcy Imisi"}
                  </span>
                  {other && (
                    <span
                      className={`rounded-full border px-2 py-0.2 text-[8px] font-bold ${
                        ROLE_META[other.role].badgeClass
                      }`}
                    >
                      {ROLE_META[other.role].shortBadge}
                    </span>
                  )}
                </div>
                <p className="mt-1 text-[11px] text-zinc-400 truncate">
                  {t.last_message_preview || t.subject || "Open conversation"}
                </p>
              </button>
            );
          })}

          {isMeFounder && (
            <div className="pt-3 mt-2 border-t border-white/10 space-y-1.5">
              <div className="text-[10px] font-bold uppercase text-amber-300">
                Start New Thread With:
              </div>
              {eligibleCounterparts.map((person) => (
                <button
                  key={person.id}
                  type="button"
                  onClick={() => openOrCreateThreadWith(person.id)}
                  className="w-full flex items-center justify-between rounded-lg bg-white/[0.03] hover:bg-white/10 px-2.5 py-1.5 text-xs cursor-pointer"
                >
                  <span className="truncate text-zinc-200">
                    {person.display_name}
                  </span>
                  <span className="text-[9px] text-amber-300 font-bold uppercase">
                    {ROLE_META[person.role].shortBadge}
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Conversation Pane */}
        <div className="lg:col-span-8 trc-card rounded-2xl flex flex-col overflow-hidden">
          {activeThread ? (
            <>
              <div className="p-4 border-b border-white/10 flex items-center justify-between">
                <div>
                  <div className="text-sm font-extrabold text-white">
                    {(isMeFounder
                      ? activeThread.counterpart?.display_name
                      : activeThread.founder?.display_name) || "Mumcy Imisi"}
                  </div>
                  <div className="text-[11px] text-zinc-400">
                    Private Leadership / Sponsor Direct Line
                  </div>
                </div>
              </div>

              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.map((m) => {
                  const mine = m.sender_id === currentUser.id;
                  return (
                    <div
                      key={m.id}
                      className={`flex ${mine ? "justify-end" : "justify-start"}`}
                    >
                      <div
                        className={`max-w-[78%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed ${
                          mine
                            ? "bg-amber-400 text-black font-semibold"
                            : "bg-white/10 text-zinc-100 border border-white/10"
                        }`}
                      >
                        {m.body}
                      </div>
                    </div>
                  );
                })}
                <div ref={endRef} />
              </div>

              <form
                onSubmit={sendMessage}
                className="p-3 border-t border-white/10 flex gap-2"
              >
                <input
                  type="text"
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  placeholder="Write a direct message..."
                  className="flex-1 rounded-xl border border-white/15 bg-black/60 px-3.5 py-2.5 text-xs text-white focus:border-amber-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="trc-gold-btn rounded-xl px-4 py-2.5 text-xs cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-center text-xs text-zinc-400">
              Select a connected leadership/partner channel on the left to start messaging.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
