"use client";

import { useState } from "react";
import Link from "next/link";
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
  messages,
  sessions,
}: {
  currentUser: Profile | null;
  messages: DeskMessage[];
  sessions: LiveInteractiveSession[];
}) {
  const [log, setLog] = useState<DeskLog[]>([]);
  const [muted, setMuted] = useState<string[]>([]);
  const [note, setNote] = useState<{
    tone: "error" | "success" | "info";
    message: string;
  } | null>(null);

  if (!isClanStaff(currentUser?.role)) return null;

  function pushLog(text: string) {
    setLog((prev) => [
      { id: `${Date.now()}-${prev.length}`, text, at: new Date().toISOString() },
      ...prev,
    ].slice(0, 12));
  }

  async function mute(message: DeskMessage) {
    const supabase = createClient();
    const { error: muteErr } = await supabase.from("trc_live_chat_mutes").insert({
      user_id: message.user_id,
      muted_by: currentUser?.id ?? null,
      reason: "Muted from LIVE lounge desk",
    });
    const who = message.user?.username || "a member";
    if (muteErr) {
      pushLog(`Could not persist mute for @${who}: ${muteErr.message}`);
      setNote({ tone: "error", message: muteErr.message });
      return;
    }
    await supabase.from("live_chat_messages").delete().eq("id", message.id);
    setMuted((prev) => (prev.includes(message.user_id) ? prev : [...prev, message.user_id]));
    pushLog(`Muted @${who} in DB and removed that line.`);
    setNote({ tone: "success", message: `Muted @${who}.` });
  }

  async function unmute(userId: string) {
    const supabase = createClient();
    const { error } = await supabase.from("trc_live_chat_mutes").delete().eq("user_id", userId);
    if (error) {
      setNote({ tone: "error", message: error.message });
      return;
    }
    setMuted((prev) => prev.filter((id) => id !== userId));
    pushLog(`Unmuted user ${userId.slice(0, 8)}.`);
    setNote({ tone: "success", message: "Member unmuted." });
  }

  async function pin(message: DeskMessage) {
    const supabase = createClient();
    const { error } = await supabase
      .from("live_chat_messages")
      .update({ is_pinned: true })
      .eq("id", message.id);
    const who = message.user?.username || "a member";
    pushLog(error ? `Pin failed for @${who}.` : `Pinned @${who}.`);
    setNote(
      error
        ? { tone: "error", message: error.message }
        : { tone: "success", message: `Pinned @${who}.` }
    );
  }

  async function endVote(session: LiveInteractiveSession) {
    const supabase = createClient();
    const { error } = await supabase
      .from("live_interactive_sessions")
      .update({ status: "closed" })
      .eq("id", session.id);
    pushLog(error ? `Could not end “${session.title}”.` : `Ended the vote “${session.title}”.`);
    setNote(
      error
        ? { tone: "error", message: error.message }
        : { tone: "success", message: `Ended “${session.title}”.` }
    );
  }

  const visible = messages.filter((message) => !muted.includes(message.user_id)).slice(0, 6);
  const openVotes = sessions.filter((session) => session.status === "live").slice(0, 4);

  return (
    <section className="trc-card rounded-3xl p-5 sm:p-6 space-y-4" data-moderator-desk="staff">
      <div>
        <p className="trc-eyebrow">Moderator desk</p>
        <h2 className="mt-1 font-display text-xl font-bold text-white">Mute, pin, and end a vote</h2>
        <p className="mt-1 text-sm text-zinc-300">Staff only. Each action is written in the log below.</p>
        <Link href="/admin/resets" className="mt-2 inline-block text-sm font-semibold text-amber-200">
          Password desk
        </Link>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="space-y-2">
          <h3 className="text-sm font-bold text-white">Lounge lines</h3>
          {visible.length === 0 ? (
            <EmptyState
              title="No lounge lines yet"
              description="Recent public chat lines appear here for mute and pin actions."
            />
          ) : (
            visible.map((message) => (
              <div key={message.id} className="rounded-2xl border border-white/10 bg-black/40 p-3">
                <p className="text-sm text-zinc-200">
                  <span className="font-semibold text-amber-200">
                    @{message.user?.username || "member"}
                  </span>{" "}
                  {message.body}
                </p>
                <div className="mt-2 flex gap-2">
                  <button type="button" onClick={() => void mute(message)} className="trc-btn-quiet min-h-0 rounded-lg px-2.5 py-1 text-sm text-zinc-200">
                    Mute
                  </button>
                  <button type="button" onClick={() => void pin(message)} className="rounded-lg border border-amber-400/40 px-2.5 py-1 text-sm text-amber-200">
                    Pin
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
        <div className="space-y-2">
          <h3 className="text-sm font-bold text-white">Open votes</h3>
          {openVotes.length === 0 ? (
            <EmptyState
              title="No live vote is open"
              description="Interactive rounds launched from the Box Game deck show up here to end."
            />
          ) : (
            openVotes.map((session) => (
              <div key={session.id} className="rounded-2xl border border-white/10 bg-black/40 p-3">
                <p className="text-sm font-semibold text-white">{session.title}</p>
                <p className="text-sm text-zinc-300">
                  {session.votes_a} · {session.votes_b}
                </p>
                <button
                  type="button"
                  onClick={() => void endVote(session)}
                  className="mt-2 rounded-lg border border-rose-400/40 px-2.5 py-1 text-sm text-rose-200"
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
          <span className="text-xs text-zinc-400">Session mutes:</span>
          {muted.map((uid) => (
            <button
              key={uid}
              type="button"
              onClick={() => void unmute(uid)}
              className="rounded-lg border border-white/15 bg-black/40 px-2.5 py-1 text-xs text-zinc-200 hover:border-amber-400/40"
            >
              Unmute {uid.slice(0, 8)}
            </button>
          ))}
        </div>
      )}
      <div data-moderator-log="yes">
        <h3 className="text-sm font-bold text-white">Log</h3>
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
              <li key={entry.id} className="text-sm text-zinc-200">
                {entry.text}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
