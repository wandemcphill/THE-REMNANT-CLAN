"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { EmptyState } from "@/components/ui/StatePrimitives";
import type { ClanRole } from "@/types/database";

export function StaffResetDesk({
  requests,
  viewerRole = null,
}: {
  requests: { id: string; username: string; status: string; created_at: string }[];
  viewerRole?: ClanRole | null;
}) {
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [note, setNote] = useState<string | null>(null);

  async function approve(username: string) {
    const supabase = createClient();
    const { data, error } = await supabase.rpc("approve_username_reset", {
      p_username: username,
    });
    if (error) {
      setNote(error.message);
      return;
    }
    setCodes((prev) => ({ ...prev, [username]: String(data || "") }));
    setNote(`Code ready for @${username}. Read it to them. It is not emailed.`);
  }

  return (
    <section className="space-y-6" data-staff-reset-desk="yes">
      <AdminSubNav viewerRole={viewerRole} />
      <header className="trc-fade-in max-w-2xl">
        <p className="trc-eyebrow">Password desk</p>
        <h1 className="mt-1 font-display text-3xl font-bold text-zinc-50 sm:text-4xl">
          Approve a username reset
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-zinc-400">
          These accounts use @members.theremnantclan.local and cannot receive email. Approve a code, then the member sets a new password on the sign-in card. Ordinary moderators can help members and traders; staff and owner resets need Mumcy Imisi or a Chief Moderator.
        </p>
      </header>
      <div className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
        {requests.length === 0 ? (
          <EmptyState title="No reset requests are waiting." />
        ) : (
          <ul>
            {requests.map((request) => (
              <li key={request.id} className="trc-row flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-semibold text-white">@{request.username}</p>
                  <p className="text-sm text-zinc-300">{request.status}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void approve(request.username)}
                  className="trc-gold-btn rounded-xl px-3 text-sm"
                >
                  Approve code
                </button>
                {codes[request.username] && (
                  <p className="w-full text-sm text-amber-200">Code: {codes[request.username]}</p>
                )}
              </li>
            ))}
          </ul>
        )}
        {note && <p className="text-sm text-zinc-200">{note}</p>}
      </div>
    </section>
  );
}
