"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { PageHeader } from "@/components/layout/PageChrome";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { feedbackTone } from "@/lib/ui/feedback-tone";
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
      <PageHeader
        eyebrow="Admin"
        title="Password reset desk"
        description="These accounts use @members.theremnantclan.local and cannot receive email. Approve a code, then the member sets a new password on the sign-in card. Ordinary moderators can help members and traders; staff and owner resets need Mumcy Imisi or a Chief Moderator."
      />
      {note ? <StatusBanner tone={feedbackTone(note)} message={note} /> : null}
      <div className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div>
          <p className="trc-eyebrow">Queue</p>
          <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">
            Pending resets
          </h2>
        </div>
        {requests.length === 0 ? (
          <EmptyState
            title="No reset requests waiting"
            description="New username reset requests appear here for staff approval."
          />
        ) : (
          <div className="overflow-x-auto -mx-1 px-1">
            <table className="trc-data-table min-w-[480px]">
              <thead>
                <tr>
                  <th>Member</th>
                  <th>Status</th>
                  <th>Requested</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {requests.map((request) => (
                  <tr key={request.id}>
                    <td className="font-semibold text-white">@{request.username}</td>
                    <td className="capitalize text-zinc-300">{request.status}</td>
                    <td className="tabular text-zinc-400">
                      {new Date(request.created_at).toLocaleString()}
                    </td>
                    <td>
                      <button
                        type="button"
                        onClick={() => void approve(request.username)}
                        className="trc-gold-btn rounded-xl px-3 text-sm"
                      >
                        Approve code
                      </button>
                      {codes[request.username] ? (
                        <p className="mt-1 text-sm text-amber-200">
                          Code: {codes[request.username]}
                        </p>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </section>
  );
}
