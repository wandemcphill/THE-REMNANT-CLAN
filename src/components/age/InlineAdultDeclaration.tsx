"use client";

import { useCallback, useEffect, useState } from "react";
import { ShieldCheck, Lock, AlertTriangle } from "lucide-react";

type DeclarationSource = "giveaway" | "raffle";

type SafeAgeStatus = {
  isAdult?: boolean;
  state?: "unattested" | "adult" | "underage" | "conflict_pending_review";
};

type Props = {
  source: DeclarationSource;
  onConfirmed?: () => void;
};

export function InlineAdultDeclaration({ source, onConfirmed }: Props) {
  const [state, setState] = useState<
    "checking" | "unattested" | "adult" | "underage" | "conflict" | "error"
  >("checking");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirmStatus = useCallback(
    (status: SafeAgeStatus) => {
      if (status.isAdult) {
        setState("adult");
        onConfirmed?.();
      } else if (status.state === "underage") {
        setState("underage");
      } else if (status.state === "conflict_pending_review") {
        setState("conflict");
      } else {
        setState("unattested");
      }
    },
    [onConfirmed],
  );

  useEffect(() => {
    let active = true;
    fetch("/api/age-attestation", { cache: "no-store" })
      .then(async (response) => {
        const body = (await response.json().catch(() => ({}))) as {
          ok?: boolean;
          error?: string;
          status?: SafeAgeStatus;
        };
        if (!active) return;
        if (!response.ok || !body.ok || !body.status) {
          setError(body.error || "Could not check your TRC age declaration.");
          setState("unattested");
          return;
        }
        confirmStatus(body.status);
      })
      .catch(() => {
        if (!active) return;
        setError("Network error while checking your TRC age declaration.");
        setState("unattested");
      });
    return () => {
      active = false;
    };
  }, [confirmStatus]);

  async function declareAdult() {
    if (busy || state !== "unattested") return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/age-attestation", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ declareAdult: true, source }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        code?: string;
        error?: string;
        status?: SafeAgeStatus;
      };
      if (!response.ok || !body.ok || !body.status) {
        if (body.code === "UNDERAGE") setState("underage");
        else if (body.code === "AGE_CONFLICT_PENDING_REVIEW") setState("conflict");
        else setError(body.error || "Could not save your 18+ declaration.");
        return;
      }
      confirmStatus(body.status);
    } catch {
      setError("Network error while saving your 18+ declaration.");
    } finally {
      setBusy(false);
    }
  }

  if (state === "checking") {
    return (
      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 text-xs text-zinc-400" aria-live="polite">
        Checking your TRC 18+ declaration…
      </div>
    );
  }

  if (state === "adult") {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-emerald-400/25 bg-emerald-400/5 p-3 text-xs text-emerald-200" role="status">
        <ShieldCheck className="h-4 w-4 shrink-0" />
        <span>Your 18+ declaration is saved on your TRC account. You can enter.</span>
      </div>
    );
  }

  if (state === "underage") {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-amber-400/25 bg-amber-400/5 p-3 text-xs text-amber-200" role="alert">
        <Lock className="mt-0.5 h-4 w-4 shrink-0" />
        <span>This TRC account is recorded as under 18 and cannot enter adult-only draws.</span>
      </div>
    );
  }

  if (state === "conflict") {
    return (
      <div className="flex items-start gap-2 rounded-xl border border-rose-400/25 bg-rose-400/5 p-3 text-xs text-rose-200" role="alert">
        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
        <span>Your TRC age records need staff review. Entry is paused until the records are reconciled.</span>
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-xl border border-amber-400/25 bg-amber-400/5 p-3">
      <div className="text-xs leading-relaxed text-zinc-300">
        This giveaway is for adults aged 18 or older. Confirm once here; your declaration is saved to your TRC account and reused for eligible adult-only draws.
      </div>
      {error ? <p role="alert" className="text-xs text-rose-300">{error}</p> : null}
      <button
        type="button"
        disabled={busy}
        onClick={() => void declareAdult()}
        className="trc-gold-btn min-h-10 rounded-lg px-4 text-xs font-black disabled:cursor-not-allowed disabled:opacity-60"
      >
        {busy ? "Saving declaration…" : "I’m 18 or older"}
      </button>
    </div>
  );
}
