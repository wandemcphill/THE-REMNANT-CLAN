"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { PageHeader } from "@/components/layout/PageChrome";
import { EmptyState, StatusBanner } from "@/components/ui/StatePrimitives";
import { feedbackTone } from "@/lib/ui/feedback-tone";
import type { ClanRole } from "@/types/database";

type ResetRow = { id: string; username: string; status: string; created_at: string };

export function StaffResetDesk({
  requests,
  viewerRole = null,
}: {
  requests: ResetRow[];
  viewerRole?: ClanRole | null;
}) {
  const router = useRouter();
  const [items, setItems] = useState<ResetRow[]>(requests);
  const [codes, setCodes] = useState<Record<string, string>>({});
  const [busyUser, setBusyUser] = useState<string | null>(null);
  const [copiedUser, setCopiedUser] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => {
    setItems(requests);
  }, [requests]);

  async function approve(username: string) {
    if (busyUser) return;
    setBusyUser(username);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("approve_username_reset", {
        p_username: username,
      });
      if (error) {
        setNote(error.message);
        return;
      }
      setCodes((prev) => ({ ...prev, [username]: String(data || "") }));
      setItems((prev) =>
        prev.map((row) =>
          row.username === username ? { ...row, status: "approved" } : row
        )
      );
      setNote(
        `Code ready for @${username}. Read it to them. It expires after 15 minutes and is not emailed.`
      );
      router.refresh();
    } catch {
      setNote("Network error approving reset code.");
    } finally {
      setBusyUser(null);
    }
  }

  async function copyCode(username: string, code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedUser(username);
      setTimeout(() => setCopiedUser(null), 2000);
    } catch {
      setNote("Could not copy automatically. Please highlight and copy the code.");
    }
  }

  return (
    <section className="space-y-6" data-staff-reset-desk="yes">
      <AdminSubNav viewerRole={viewerRole} />
      <PageHeader
        eyebrow="Admin"
        title="Password reset desk"
        description="These accounts use @members.theremnantclan.local and cannot receive email. Approve a code, then the member sets a new password on the sign-in card. Codes expire after 15 minutes. Ordinary moderators can help members and traders; staff and owner resets need Mumcy Imisi or a Chief Moderator."
      />
      {note ? <StatusBanner tone={feedbackTone(note)} message={note} /> : null}
      <div className="trc-card rounded-3xl p-5 sm:p-6 space-y-4">
        <div>
          <p className="trc-eyebrow">Queue</p>
          <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">
            Pending resets
          </h2>
        </div>
        {items.length === 0 ? (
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
                {items.map((request) => (
                  <tr key={request.id}>
                    <td className="font-semibold text-[var(--trc-ink)]">@{request.username}</td>
                    <td className="capitalize text-[var(--trc-ink-soft)]">{request.status}</td>
                    <td className="tabular text-[var(--trc-ink-muted)]">
                      {new Date(request.created_at).toLocaleString()}
                    </td>
                    <td>
                      <button
                        type="button"
                        disabled={busyUser === request.username}
                        onClick={() => void approve(request.username)}
                        className="trc-gold-btn rounded-xl px-3 text-sm disabled:opacity-50"
                      >
                        {busyUser === request.username ? "Approving..." : "Approve code"}
                      </button>
                      {codes[request.username] ? (
                        <div className="mt-1.5 flex items-center gap-2 text-sm">
                          <span className="font-mono font-bold text-[var(--trc-blue)]">
                            Code: {codes[request.username]}
                          </span>
                          <button
                            type="button"
                            onClick={() => void copyCode(request.username, codes[request.username])}
                            className="trc-btn-quiet !min-h-0 !px-2 !py-0.5 text-xs"
                          >
                            {copiedUser === request.username ? (
                              <>
                                <Check className="h-3 w-3 text-[var(--trc-mint)]" /> Copied
                              </>
                            ) : (
                              <>
                                <Copy className="h-3 w-3" /> Copy
                              </>
                            )}
                          </button>
                        </div>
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
