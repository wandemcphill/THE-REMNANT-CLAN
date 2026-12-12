"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { LiveInteractiveSession, Profile } from "@/types/database";
import { isClanStaff } from "@/lib/clan-config";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";

interface DeskMessage {
  id: string;
  user_id: string;
  body: string;
  is_pinned?: boolean;
  user?: { username?: string; display_name?: string };
}

interface DeskLog {
  id: string;
  text: string;
  at: string;
}

export function ModeratorDesk({
  currentUser,
  messages: initialMessages,
  sessions: initialSessions,
}: {
  currentUser: Profile | null;
  messages: DeskMessage[];
  sessions: LiveInteractiveSession[];
}) {
  const router = useRouter();
  const staff = isClanStaff(currentUser?.role);
  const [log, setLog] = useState<DeskLog[]>([]);
  const [muted, setMuted] = useState<string[]>([]);
  const [deskMessages, setDeskMessages] = useState<DeskMessage[]>(initialMessages);
  const [deskSessions, setDeskSessions] = useState<LiveInteractiveSession[]>(initialSessions);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [note, setNote] = useState<{
    tone: "error" | "success" | "info";
    message: string;
  } | null>(null);

  useEffect(() => {
    setDeskMessages(initialMessages);
  }, [initialMessages]);

  useEffect(() => {
    setDeskSessions(initialSessions);
  }, [initialSessions]);

  // Hydrate persisted mutes from DB so staff can always see and unmute across reloads
  useEffect(() => {
    if (!staff) return;
    let cancelled = false;
    const supabase = createClient();
    void (async () => {
      try {
        const { data } = await supabase
          .from("trc_live_chat_mutes")
          .select("user_id")
          .limit(100);
        if (cancelled || !Array.isArray(data)) return;
        const ids = Array.from(
          new Set(
            data
              .map((row: { user_id?: unknown }) =>
                typeof row.user_id === "string" ? row.user_id : "",
              )
              .filter(Boolean),
          ),
        );
        setMuted(ids);
      } catch {
        // Non-blocking fallback
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [staff]);

  if (!staff) return null;

  function pushLog(text: string) {
    setLog((prev) =>
      [
        { id: `${Date.now()}-${prev.length}`, text, at: new Date().toISOString() },
        ...prev,
      ].slice(0, 12),
    );
  }

  async function mute(message: DeskMessage) {
    if (busyId) return;
    setBusyId(message.id);
    const supabase = createClient();
    const who = message.user?.username || "a member";
    try {
      if (!muted.includes(message.user_id)) {
        const { error: muteErr } = await supabase.from("trc_live_chat_mutes").insert({
          user_id: message.user_id,
          muted_by: currentUser?.id ?? null,
          reason: "Muted from LIVE lounge desk",
        });
        if (muteErr && !muteErr.message.toLowerCase().includes("duplicate")) {
          pushLog(`Could not persist mute for @${who}: ${muteErr.message}`);
          setNote({ tone: "error", message: muteErr.message });
          return;
        }
      }
      const { error: delErr } = await supabase
        .from("live_chat_messages")
        .delete()
        .eq("id", message.id);
      if (delErr) {
        setNote({ tone: "error", message: delErr.message });
        return;
      }
      setMuted((prev) => (prev.includes(message.user_id) ? prev : [...prev, message.user_id]));
      setDeskMessages((prev) => prev.filter((m) => m.id !== message.id));
      pushLog(`Muted @${who} in DB and removed that line.`);
      setNote({ tone: "success", message: `Muted @${who}.` });
      router.refresh();
    } catch {
      setNote({ tone: "error", message: "Network error while muting member." });
    } finally {
      setBusyId(null);
    }
  }

  async function unmute(userId: string) {
    if (busyId) return;
    setBusyId(userId);
    const supabase = createClient();
    try {
      const { error } = await supabase.from("trc_live_chat_mutes").delete().eq("user_id", userId);
      if (error) {
        setNote({ tone: "error", message: error.message });
        return;
      }
      setMuted((prev) => prev.filter((id) => id !== userId));
      pushLog(`Unmuted user ${userId.slice(0, 8)}.`);
      setNote({ tone: "success", message: "Member unmuted." });
      router.refresh();
    } catch {
      setNote({ tone: "error", message: "Network error while unmuting member." });
    } finally {
      setBusyId(null);
    }
  }

  async function togglePin(message: DeskMessage) {
    if (busyId) return;
    setBusyId(message.id);
    const nextPinned = !message.is_pinned;
    const supabase = createClient();
    const who = message.user?.username || "a member";
    try {
      const { error } = await supabase
        .from("live_chat_messages")
        .update({ is_pinned: nextPinned })
        .eq("id", message.id);
      if (error) {
        pushLog(`Pin toggle failed for @${who}.`);
        setNote({ tone: "error", message: error.message });
        return;
      }
      setDeskMessages((prev) =>
        prev.map((m) => (m.id === message.id ? { ...m, is_pinned: nextPinned } : m)),
      );
      pushLog(nextPinned ? `Pinned @${who}.` : `Unpinned @${who}.`);
      setNote({
        tone: "success",
        message: nextPinned ? `Pinned @${who}.` : `Unpinned @${who}.`,
      });
    } catch {
      setNote({ tone: "error", message: "Network error updating pin state." });
    } finally {
      setBusyId(null);
    }
  }

  async function endVote(session: LiveInteractiveSession) {
    if (busyId) return;
    setBusyId(session.id);
    const supabase = createClient();
    try {
      const { error } = await supabase
        .from("live_interactive_sessions")
        .update({ status: "closed" })
        .eq("id", session.id);
      if (error) {
        pushLog(`Could not end “${session.title}”.`);
        setNote({ tone: "error", message: error.message });
        return;
      }
      setDeskSessions((prev) =>
        prev.map((s) => (s.id === session.id ? { ...s, status: "closed" } : s)),
      );
      pushLog(`Ended the vote “${session.title}”.`);
      setNote({ tone: "success", message: `Ended “${session.title}”.` });
      router.refresh();
    } catch {
      setNote({ tone: "error", message: "Network error closing vote." });
    } finally {
      setBusyId(null);
    }
  }

  const visible = deskMessages.filter((message) => !muted.includes(message.user_id)).slice(0, 6);
  const openVotes = deskSessions.filter((session) => session.status === "live").slice(0, 4);

  return (
    <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4" data-moderator-desk="staff">
      <div>
        <p className="trc-eyebrow">Moderator desk</p>
        <h2 className="mt-1 font-display text-xl font-bold text-[var(--trc-ink)]">
          Mute, pin, and end a vote
        </h2>
        <p className="mt-1 text-sm text-[var(--trc-ink-muted)]">
          Staff only. Persisted mutes stay active across sessions until unmuted below.
        </p>
        <Link href="/admin/resets" className="mt-2 inline-block text-sm font-semibold text-amber-200">
          Password desk
        </Link>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-2">
          <h3 className="text-sm font-bold text-[var(--trc-ink)]">Lounge lines</h3>
          {visible.length === 0 ? (
            <EmptyState
              title="No lounge lines yet"
              description="Recent public chat lines appear here for mute and pin actions."
            />
          ) : (
            visible.map((message) => (
              <div
                key={message.id}
                className="rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-3"
              >
                <p className="text-sm text-[var(--trc-ink-soft)]">
                  <span className="font-semibold text-[var(--trc-mint)]">
                    @{message.user?.username || "member"}
                  </span>{" "}
                  {message.body}
                </p>
                <div className="mt-2 flex gap-2">
                  <button
                    type="button"
                    disabled={busyId === message.id}
                    onClick={() => void mute(message)}
                    className="trc-btn-quiet min-h-0 rounded-lg px-2.5 py-1 text-sm cursor-pointer disabled:opacity-50"
                  >
                    Mute
                  </button>
                  <button
                    type="button"
                    disabled={busyId === message.id}
                    onClick={() => void togglePin(message)}
                    className="rounded-lg border border-amber-400/40 px-2.5 py-1 text-sm text-amber-200 cursor-pointer disabled:opacity-50"
                  >
                    {message.is_pinned ? "Unpin" : "Pin"}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-bold text-[var(--trc-ink)]">Open votes</h3>
          {openVotes.length === 0 ? (
            <EmptyState
              title="No live vote is open"
              description="Interactive rounds launched from the Box Game deck show up here to end."
            />
          ) : (
            openVotes.map((session) => (
              <div
                key={session.id}
                className="rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] p-3"
              >
                <p className="text-sm font-semibold text-[var(--trc-ink)]">{session.title}</p>
                <p className="text-sm text-[var(--trc-ink-muted)] tabular-nums">
                  {session.votes_a} · {session.votes_b}
                </p>
                <button
                  type="button"
                  disabled={busyId === session.id}
                  onClick={() => void endVote(session)}
                  className="mt-2 rounded-lg border border-rose-400/40 px-2.5 py-1 text-sm text-rose-200 cursor-pointer disabled:opacity-50"
                >
                  End vote
                </button>
              </div>
            ))
          )}
        </div>
      </div>
      {note ? <StatusBanner tone={note.tone} message={note.message} /> : null}
      {muted.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs text-[var(--trc-ink-muted)]">Active mutes ({muted.length}):</span>
          {muted.map((uid) => (
            <button
              key={uid}
              type="button"
              disabled={busyId === uid}
              onClick={() => void unmute(uid)}
              className="rounded-lg border border-[var(--trc-border)] bg-[var(--trc-surface-elevated)] px-2.5 py-1 text-xs text-[var(--trc-ink)] hover:border-[var(--trc-flame)] cursor-pointer disabled:opacity-50"
            >
              Unmute {uid.slice(0, 8)}
            </button>
          ))}
        </div>
      )}
      <div data-moderator-log="yes">
        <h3 className="text-sm font-bold text-[var(--trc-ink)]">Log</h3>
        {log.length === 0 ? (
          <div className="mt-2">
            <EmptyState
              title="No actions yet this sitting"
              description="Mute, pin, and end-vote actions are listed here for this session."
            />
          </div>
        ) : (
          <ul className="mt-2 space-y-1">
            {log.map((entry) => (
              <li key={entry.id} className="text-sm text-[var(--trc-ink-soft)]">
                {entry.text}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
