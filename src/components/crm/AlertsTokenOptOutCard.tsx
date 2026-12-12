"use client";

import { useState } from "react";
import { BellOff, CheckCircle2, Loader2 } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { StatusBanner } from "@/components/ui/StatePrimitives";

export function AlertsTokenOptOutCard({
  token,
  channel,
}: {
  token: string;
  channel: string;
}) {
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function confirmOptOut() {
    setBusy(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data, error: rpcErr } = await supabase.rpc(
        "opt_out_audience_alerts",
        {
          p_token: token,
          p_channel: channel || "all",
        }
      );
      if (rpcErr) {
        setError(rpcErr.message);
        return;
      }
      if (!data?.opted_out) {
        setError(
          "This unsubscribe link has expired or was already used. Sign in below to manage alert channels."
        );
        return;
      }
      setDone(true);
    } catch {
      setError("Network error while processing unsubscribe. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="trc-card-glow rounded-3xl p-6 text-center space-y-3">
      {done ? (
        <>
          <CheckCircle2 className="h-8 w-8 text-[var(--trc-mint)] mx-auto" />
          <h1 className="font-display text-xl font-bold text-[var(--trc-ink)]">
            You Have Been Unsubscribed
          </h1>
          <p className="text-xs text-[var(--trc-ink-muted)]">
            Your opt-out was processed immediately. You will no longer receive
            automated LIVE alerts on that channel unless you opt back in below.
          </p>
        </>
      ) : (
        <>
          <BellOff className="h-8 w-8 text-[var(--trc-flame)] mx-auto" />
          <h1 className="font-display text-xl font-bold text-[var(--trc-ink)]">
            Confirm Alert Unsubscribe
          </h1>
          <p className="text-xs text-[var(--trc-ink-muted)] max-w-md mx-auto">
            Click below to opt out of{" "}
            <strong className="text-[var(--trc-ink)]">
              {channel === "email"
                ? "Email"
                : channel === "whatsapp"
                  ? "WhatsApp"
                  : "all automated"}
            </strong>{" "}
            TRC LIVE show alerts. We ask for a click so email link scanners
            cannot unsubscribe you accidentally.
          </p>
          {error ? <StatusBanner tone="error" message={error} /> : null}
          <button
            type="button"
            disabled={busy}
            onClick={confirmOptOut}
            className="trc-btn-primary inline-flex items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-xs cursor-pointer disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            <span>{busy ? "Processing..." : "Confirm Unsubscribe"}</span>
          </button>
        </>
      )}
    </div>
  );
}
