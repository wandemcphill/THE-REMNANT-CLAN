"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { TrcTraderProfile, TrcTraderStatus } from "@/lib/finance/types";

export type TraderDocumentRow = {
  id: string;
  trader_profile_id: string;
  doc_type: string;
  storage_path: string;
  mime_type: string | null;
  uploaded_at: string;
};

type Decision = "approve" | "reject" | "suspend" | "freeze" | "request_info";

const NEEDS_REASON = new Set<Decision>(["reject", "suspend", "freeze"]);

const STATUS_FOR_DECISION: Record<Decision, TrcTraderStatus> = {
  approve: "approved",
  reject: "rejected",
  suspend: "suspended",
  freeze: "frozen",
  request_info: "pending_review",
};

const fieldClass =
  "mt-1 w-full border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100";

function stamp(value: string | null | undefined): string {
  if (!value) return "—";
  return `${value.slice(0, 16).replace("T", " ")} UTC`;
}

function documentUrl(contact: Record<string, unknown> | null | undefined): string | null {
  const value = contact?.document_url;
  if (typeof value !== "string" || !value.trim()) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    return url.toString();
  } catch {
    return null;
  }
}

export function TraderReviewClient({
  traders,
  documents,
  loadError,
}: {
  traders: TrcTraderProfile[];
  documents: TraderDocumentRow[];
  loadError: string | null;
}) {
  const router = useRouter();
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const docsByProfile = documents.reduce<Record<string, TraderDocumentRow[]>>((acc, doc) => {
    const list = acc[doc.trader_profile_id] || [];
    list.push(doc);
    acc[doc.trader_profile_id] = list;
    return acc;
  }, {});

  async function review(profileId: string, decision: Decision) {
    const reason = (reasons[profileId] || "").trim();
    if (NEEDS_REASON.has(decision) && !reason) {
      setMsg("A reason is required to reject, suspend, or freeze.");
      return;
    }
    setBusy(profileId);
    setMsg(null);
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_trader_review_application", {
      p_profile_id: profileId,
      p_decision: decision,
      p_reason: reason || null,
    });
    setBusy(null);
    if (error) {
      setMsg(error.message);
      return;
    }
    setMsg(`Recorded ${decision.replace("_", " ")}.`);
    router.refresh();
  }

  if (loadError) {
    return (
      <p className="text-sm text-rose-300" role="alert">
        {loadError}
      </p>
    );
  }

  if (traders.length === 0) {
    return <p className="text-sm text-zinc-500">No trader applications.</p>;
  }

  return (
    <div>
      {msg ? (
        <p className="mb-4 text-sm text-amber-200" role="status">
          {msg}
        </p>
      ) : null}
      <ul className="divide-y divide-zinc-800 border-t border-zinc-800">
        {traders.map((trader) => {
          const docs = docsByProfile[trader.id] || [];
          const docUrl = documentUrl(trader.contact_json);
          return (
            <li key={trader.id} className="py-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-zinc-100">
                  {trader.legal_name}{" "}
                  <span className="text-zinc-500">@{trader.username}</span>
                </p>
                <p className="text-[11px] uppercase tracking-wide text-amber-200">
                  {trader.status}
                </p>
              </div>
              <p className="mt-1 text-xs text-zinc-500">
                Nationality {trader.nationality} · Operates in {trader.country_of_operation} ·
                Submitted {stamp(trader.created_at)}
              </p>
              {trader.trading_experience ? (
                <p className="mt-2 max-w-2xl text-sm text-zinc-300">{trader.trading_experience}</p>
              ) : null}
              {docUrl ? (
                <p className="mt-2 break-all text-sm text-zinc-300">
                  Document{" "}
                  <a
                    href={docUrl}
                    className="text-amber-300 hover:underline"
                    rel="noreferrer"
                    target="_blank"
                  >
                    {docUrl}
                  </a>
                </p>
              ) : null}
              {trader.rejection_reason ? (
                <p className="mt-2 text-sm text-rose-200">Reason: {trader.rejection_reason}</p>
              ) : null}
              <div className="mt-3">
                <p className="text-[11px] uppercase tracking-wide text-zinc-500">Documents</p>
                {docs.length === 0 ? (
                  <p className="mt-1 text-xs text-zinc-500">No private documents attached.</p>
                ) : (
                  <ul className="mt-1 space-y-1">
                    {docs.map((doc) => (
                      <li key={doc.id} className="font-mono text-xs text-zinc-300">
                        {doc.doc_type} · {doc.storage_path}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              <label className="mt-3 block max-w-lg text-xs text-zinc-400">
                Review note
                <input
                  className={fieldClass}
                  value={reasons[trader.id] || ""}
                  onChange={(e) =>
                    setReasons((prev) => ({ ...prev, [trader.id]: e.target.value }))
                  }
                />
              </label>
              <div className="mt-3 flex flex-wrap gap-2">
                {(
                  [
                    ["approve", "Approve"],
                    ["request_info", "Request info"],
                    ["reject", "Reject"],
                    ["suspend", "Suspend"],
                    ["freeze", "Freeze"],
                  ] as const
                ).map(([decision, label]) => (
                  <button
                    key={decision}
                    type="button"
                    disabled={busy === trader.id || trader.status === STATUS_FOR_DECISION[decision]}
                    onClick={() => void review(trader.id, decision)}
                    className={
                      decision === "approve"
                        ? "bg-amber-500 px-3 py-1.5 text-sm font-medium text-zinc-950 disabled:opacity-50"
                        : "border border-zinc-600 px-3 py-1.5 text-sm text-zinc-200 disabled:opacity-50"
                    }
                  >
                    {label}
                  </button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function traderReviewRank(status: TrcTraderStatus): number {
  const rank: Record<TrcTraderStatus, number> = {
    submitted: 0,
    pending_review: 1,
    draft: 2,
    rejected: 3,
    suspended: 4,
    frozen: 5,
    approved: 6,
  };
  return rank[status] ?? 9;
}
