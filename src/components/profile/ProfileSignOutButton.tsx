"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, LogOut } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export function ProfileSignOutButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function signOut() {
    if (pending) return;
    setPending(true);
    setError(null);

    try {
      const { error: signOutError } = await createClient().auth.signOut({
        // Keep sign-out local to this browser/device; do not terminate other sessions.
        scope: "local",
      });
      if (signOutError) throw signOutError;
      router.replace("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign out. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={signOut}
        disabled={pending}
        aria-busy={pending}
        className="trc-btn-quiet inline-flex items-center gap-1.5 text-xs text-rose-300 hover:border-rose-400/60 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {pending ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
        ) : (
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
        )}
        {pending ? "Signing out…" : "Sign out"}
      </button>
      {error ? (
        <p role="alert" className="max-w-xs text-[11px] text-rose-300">
          {error}
        </p>
      ) : null}
    </div>
  );
}
