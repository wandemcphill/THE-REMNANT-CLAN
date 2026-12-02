"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { AdminSubNav } from "@/components/admin/AdminSubNav";

export function StaffResetDesk({
  requests,
}: {
  requests: { id: string; username: string; status: string; created_at: string }[];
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
    <section className="space-y-4" data-staff-reset-desk="yes">
      <AdminSubNav />
      <div>
        <p className="text-sm font-semibold text-amber-200">Password desk</p>
        <h1 className="text-2xl font-black text-white">Approve a username reset</h1>
        <p className="mt-2 text-sm text-zinc-300">
          These accounts use @members.theremnantclan.local and cannot receive email. Approve a code, then the member sets a new password on the sign-in card.
        </p>
      </div>
      {requests.length === 0 ? (
        <p className="trc-card rounded-2xl p-5 text-sm text-zinc-300">No reset requests are waiting.</p>
      ) : (
        <ul className="space-y-2">
          {requests.map((request) => (
            <li key={request.id} className="trc-card flex flex-wrap items-center justify-between gap-3 rounded-2xl p-4">
              <div>
                <p className="text-sm font-semibold text-white">@{request.username}</p>
                <p className="text-sm text-zinc-300">{request.status}</p>
              </div>
              <button
                type="button"
                onClick={() => void approve(request.username)}
                className="trc-gold-btn rounded-xl px-3 py-2 text-sm"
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
    </section>
  );
}
