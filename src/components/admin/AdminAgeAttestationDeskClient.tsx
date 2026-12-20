"use client";

import { useCallback, useEffect, useState } from "react";

interface ConflictRecord {
  userId: string;
  username: string | null;
  displayName: string | null;
  status: string;
  conflictReason: string | null;
  legacySources: Record<string, unknown>;
  updatedAt: string;
}

export function AdminAgeAttestationDeskClient() {
  const [conflicts, setConflicts] = useState<ConflictRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [selectedUserId, setSelectedUserId] = useState("");
  const [resolvedDob, setResolvedDob] = useState("");
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const loadConflicts = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/age-attestation");
      const json = (await res.json()) as {
        ok?: boolean;
        conflicts?: ConflictRecord[];
        error?: string;
      };
      if (!res.ok || !json.ok) {
        setError(json.error || "Unable to load age conflict queue.");
        return;
      }
      setConflicts(json.conflicts ?? []);
    } catch {
      setError("Network error while loading age conflicts.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadConflicts();
  }, [loadConflicts]);

  async function handleResolve(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    setMessage(null);
    try {
      const res = await fetch("/api/admin/age-attestation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: selectedUserId.trim(),
          resolvedDob: resolvedDob.trim(),
          reason: reason.trim(),
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        status?: { state: string };
      };
      if (!res.ok || !json.ok) {
        setError(json.error || "Resolution failed.");
        return;
      }
      setMessage(`Resolved account ${selectedUserId.trim()} -> state: ${json.status?.state ?? "staff_resolved"}.`);
      setSelectedUserId("");
      setResolvedDob("");
      setReason("");
      await loadConflicts();
    } catch {
      setError("Network error while saving reconciliation.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      {error && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-950/40 p-3 text-sm text-rose-200">
          {error}
        </div>
      )}
      {message && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/40 p-3 text-sm text-emerald-200">
          {message}
        </div>
      )}

      <section className="rounded-xl border border-white/10 bg-neutral-900/80 p-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-white">
              Pending DOB Reconciliation Queue ({conflicts.length})
            </h2>
            <p className="text-xs text-neutral-400">
              Accounts where legacy Connections and JAPA date-of-birth records disagreed remain blocked from adult actions until an audited clan admin resolves them.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadConflicts()}
            className="rounded-lg border border-white/15 bg-neutral-800 px-3 py-1.5 text-xs font-medium text-white hover:bg-neutral-700"
          >
            Refresh
          </button>
        </div>

        {loading ? (
          <p className="mt-4 text-xs text-neutral-400">Loading conflict queue...</p>
        ) : conflicts.length === 0 ? (
          <p className="mt-4 rounded-lg border border-emerald-500/20 bg-emerald-950/20 p-3 text-xs text-emerald-200">
            No pending DOB conflicts. All reconciled accounts are consistent across Connections and JAPA.
          </p>
        ) : (
          <div className="mt-4 space-y-2">
            {conflicts.map((c) => (
              <div
                key={c.userId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-500/30 bg-amber-950/20 p-3 text-xs"
              >
                <div>
                  <div className="font-semibold text-white">
                    {c.displayName || c.username || c.userId}{" "}
                    <span className="font-mono text-neutral-400">({c.userId})</span>
                  </div>
                  <div className="mt-0.5 text-amber-200">{c.conflictReason}</div>
                  <div className="mt-1 font-mono text-[11px] text-neutral-300">
                    Legacy values: {JSON.stringify(c.legacySources)}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedUserId(c.userId)}
                  className="rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-neutral-950 hover:bg-amber-300"
                >
                  Select to Resolve
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className="rounded-xl border border-white/10 bg-neutral-900/80 p-5">
        <h2 className="text-base font-semibold text-white">
          Audited Staff DOB Resolution / Genuine-Mistake Correction
        </h2>
        <p className="mt-1 text-xs text-neutral-400">
          Self-resolution is blocked server-side. Every change is logged immutably to both{" "}
          <code>trc_account_age_audit_logs</code> and <code>trc_coin_audit_events</code>.
        </p>

        <form onSubmit={handleResolve} className="mt-4 grid gap-4 md:grid-cols-3">
          <div>
            <label htmlFor="age-target-user" className="block text-xs font-medium text-neutral-300">
              TRC User ID (UUID)
            </label>
            <input
              id="age-target-user"
              type="text"
              required
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              placeholder="00000000-0000-0000-0000-000000000000"
              className="mt-1 w-full rounded-lg border border-white/15 bg-neutral-950 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label htmlFor="age-resolved-dob" className="block text-xs font-medium text-neutral-300">
              Verified Date of Birth
            </label>
            <input
              id="age-resolved-dob"
              type="date"
              required
              value={resolvedDob}
              onChange={(e) => setResolvedDob(e.target.value)}
              className="mt-1 w-full rounded-lg border border-white/15 bg-neutral-950 px-3 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label htmlFor="age-resolve-reason" className="block text-xs font-medium text-neutral-300">
              Audit Reason (min 6 chars)
            </label>
            <input
              id="age-resolve-reason"
              type="text"
              required
              minLength={6}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Verified against support ticket #..."
              className="mt-1 w-full rounded-lg border border-white/15 bg-neutral-950 px-3 py-2 text-xs text-white"
            />
          </div>
          <div className="md:col-span-3">
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-neutral-950 hover:bg-emerald-400 disabled:opacity-50"
            >
              {submitting ? "Saving audited resolution..." : "Save Staff Resolution"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
