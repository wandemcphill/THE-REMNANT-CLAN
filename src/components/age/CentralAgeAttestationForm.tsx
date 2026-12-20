"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ShieldCheck, Lock, AlertTriangle } from "lucide-react";

export interface CentralAgeAttestationFormProps {
  /** Feature context shown to the user (e.g., "TRC Connections", "JAPA"). */
  featureName: string;
  /** Source tag recorded for provenance ("connections" | "japa" | "central"). */
  source: "connections" | "japa" | "central";
  /** Brief description of which action requires 18+ eligibility. */
  actionSummary?: string;
  /** Called once central 18+ eligibility is confirmed so the caller can continue the intended action. */
  onConfirmedAdult: (status: { ageYears: number | null }) => void;
  /** Called if the submitted DOB confirms the account is under 18 (now locked globally). */
  onLockedUnderage?: () => void;
  /** Optional cancel/back callback (e.g. closing modal to return to public previews). */
  onCancel?: () => void;
}

export function CentralAgeAttestationForm({
  featureName,
  source,
  actionSummary,
  onConfirmedAdult,
  onLockedUnderage,
  onCancel,
}: CentralAgeAttestationFormProps) {
  const [dob, setDob] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [underageLocked, setUnderageLocked] = useState(false);
  const [conflictBlocked, setConflictBlocked] = useState(false);

  const today = new Date().toISOString().slice(0, 10);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!dob || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/age-attestation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ dateOfBirth: dob, source }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        ok?: boolean;
        code?: string;
        error?: string;
        status?: { isAdult?: boolean; ageYears?: number | null; state?: string };
      };

      if (res.ok && data.ok && data.status?.isAdult) {
        onConfirmedAdult({ ageYears: data.status.ageYears ?? null });
        return;
      }

      if (data.code === "UNDERAGE") {
        setUnderageLocked(true);
        onLockedUnderage?.();
        return;
      }

      if (data.code === "AGE_CONFLICT_PENDING_REVIEW") {
        setConflictBlocked(true);
        return;
      }

      setError(data.error || "Could not confirm your date of birth. Please check and try again.");
    } catch {
      setError("Network issue while saving your date of birth. Please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (underageLocked) {
    return (
      <div className="rounded-2xl border border-amber-500/30 bg-neutral-950/95 p-6 text-left shadow-xl">
        <div className="flex items-center gap-2 text-amber-300">
          <Lock className="h-5 w-5" />
          <h2 className="text-lg font-bold text-white">18+ Eligibility Required</h2>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-neutral-300">
          {featureName} participation is restricted to TRC members aged 18 and above. Your date of
          birth has been stored privately on your TRC account. You can continue exploring public
          previews and general TRC games.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-xl border border-white/15 bg-neutral-800 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-700"
            >
              Return to Previews
            </button>
          )}
          <Link
            href="/games"
            className="rounded-xl bg-amber-400 px-4 py-2 text-sm font-semibold text-neutral-950 hover:bg-amber-300"
          >
            Explore TRC Games
          </Link>
        </div>
      </div>
    );
  }

  if (conflictBlocked) {
    return (
      <div className="rounded-2xl border border-rose-500/30 bg-neutral-950/95 p-6 text-left shadow-xl">
        <div className="flex items-center gap-2 text-rose-300">
          <AlertTriangle className="h-5 w-5" />
          <h2 className="text-lg font-bold text-white">Account Age Review Pending</h2>
        </div>
        <p className="mt-3 text-sm leading-relaxed text-neutral-300">
          Your account has conflicting date-of-birth records from earlier TRC features. Adult-only
          participation is paused until TRC staff completes a quick reconciliation review.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-xl border border-white/15 bg-neutral-800 px-4 py-2 text-sm font-semibold text-white hover:bg-neutral-700"
            >
              Back to Previews
            </button>
          )}
          <Link
            href="/help"
            className="rounded-xl bg-white px-4 py-2 text-sm font-semibold text-neutral-950 hover:bg-neutral-200"
          >
            Contact TRC Support
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-amber-400/25 bg-neutral-950/95 p-6 text-left shadow-xl">
      <div className="flex items-center gap-2 text-amber-300">
        <ShieldCheck className="h-5 w-5" />
        <span className="text-xs font-bold uppercase tracking-[0.18em]">
          One-Time TRC 18+ Confirmation
        </span>
      </div>
      <h2 className="mt-2 text-xl font-bold text-white">Confirm your date of birth once</h2>
      <p className="mt-2 text-sm leading-relaxed text-neutral-300">
        {actionSummary ??
          `${featureName} requires 18+ eligibility for participation. Enter your date of birth once to unlock eligible adult TRC features.`}
      </p>

      <ul className="mt-3 space-y-1.5 rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-neutral-300">
        <li>• Stored privately on your TRC account — never shown on your public profile.</li>
        <li>• Asked only once and automatically reused across TRC Connections, JAPA, and other 18+ features.</li>
        <li>• Locked once confirmed to protect younger members (separate from KYC / identity verification).</li>
      </ul>

      <form onSubmit={handleSubmit} className="mt-4 space-y-3">
        <div>
          <label
            htmlFor={`trc-central-dob-${source}`}
            className="block text-xs font-semibold uppercase tracking-wider text-neutral-300"
          >
            Date of birth
          </label>
          <input
            id={`trc-central-dob-${source}`}
            type="date"
            required
            min="1900-01-01"
            max={today}
            value={dob}
            onChange={(e) => setDob(e.target.value)}
            disabled={submitting}
            className="mt-1.5 w-full rounded-xl border border-white/15 bg-neutral-900 px-3.5 py-2.5 text-sm text-white focus:border-amber-400 focus:outline-none"
          />
        </div>

        {error && (
          <p role="alert" className="text-xs font-medium text-rose-300">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="submit"
            disabled={!dob || submitting}
            className="rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-bold text-neutral-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {submitting ? "Confirming..." : "Confirm & Continue"}
          </button>
          {onCancel && (
            <button
              type="button"
              onClick={onCancel}
              className="rounded-xl border border-white/15 px-4 py-2.5 text-sm font-medium text-neutral-300 hover:bg-white/5"
            >
              Keep Browsing Previews
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
