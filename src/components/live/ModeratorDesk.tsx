"use client";

import { useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { LiveInteractiveSession, Profile } from "@/types/database";
import { isClanStaff } from "@/lib/clan-config";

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
  const [note, setNote] = useState<string | null>(null);

  if (!isClanStaff(currentUser?.role)) return null;

  function pushLog(text: string) {
    setLog((prev) => [
      { id: `${Date.now()}-${prev.length}`, text, at: new Date().toISOString() },
      ...prev,
    ].slice(0, 12));
  }

  async function mute(message: DeskMessage) {
    const supabase = createClient();
    await supabase.from("live_chat_messages").delete().eq("id", message.id);
    setMuted((prev) => (prev.includes(message.user_id) ? prev : [...prev, message.user_id]));
    const who = message.user?.username || "a member";
    pushLog(`Muted @${who} and removed that line.`);
    setNote(`Muted @${who}.`);
  }

  async function pin(message: DeskMessage) {
    const supabase = createClient();
    const { error } = await supabase
      .from("live_chat_messages")
      .update({ is_pinned: true })
      .eq("id", message.id);
    const who = message.user?.username || "a member";
    pushLog(error ? `Pin failed for @${who}.` : `Pinned @${who}.`);
    setNote(error ? error.message : `Pinned @${who}.`);
  }

  async function endVote(session: LiveInteractiveSession) {
    const supabase = createClient();
    const { error } = await supabase
      .from("live_interactive_sessions")
      .update({ status: "closed" })
      .eq("id", session.id);
    pushLog(error ? `Could not end “${session.title}”.` : `Ended the vote “${session.title}”.`);
    setNote(error ? error.message : `Ended “${session.title}”.`);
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
            <div className="trc-empty">
              <p className="text-sm text-zinc-300">No lounge lines yet.</p>
            </div>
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
            <div className="trc-empty">
              <p className="text-sm text-zinc-300">No live vote is open.</p>
            </div>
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
      {note && <p className="text-sm text-emerald-200">{note}</p>}
      <div data-moderator-log="yes">
        <h3 className="text-sm font-bold text-white">Log</h3>
        {log.length === 0 ? (
          <div className="trc-empty mt-2">
            <p className="text-sm text-zinc-300">No actions yet this sitting.</p>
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
