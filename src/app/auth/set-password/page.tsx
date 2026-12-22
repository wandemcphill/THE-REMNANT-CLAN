"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

function SetPasswordContent() {
  const searchParams = useSearchParams();
  const tokenHash = searchParams.get("token_hash");
  const linkType = searchParams.get("type");
  const supabase = useMemo(() => createClient(), []);
  const [status, setStatus] = useState<"verifying" | "ready" | "error" | "done">("verifying");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function verifySetupLink() {
      setStatus("verifying");
      setError("");

      const { data: sessionData } = await supabase.auth.getSession();
      const currentUser = sessionData.session?.user;

      if (currentUser?.app_metadata?.account_origin === "sponsored_giveaway_sponsor") {
        if (!cancelled) {
          setUsername(String(currentUser.user_metadata?.username ?? ""));
          setStatus("ready");
        }
        return;
      }

      if (currentUser) {
        await supabase.auth.signOut();
      }

      if (!tokenHash || linkType !== "recovery") {
        if (!cancelled) {
          setError("This password setup link is missing or invalid. Ask the TRC administrator to send a new one.");
          setStatus("error");
        }
        return;
      }

      const { data, error: verifyError } = await supabase.auth.verifyOtp({
        token_hash: tokenHash,
        type: "recovery",
      });

      if (cancelled) return;

      if (verifyError || !data.user) {
        setError("This password setup link has expired or has already been used. Ask the TRC administrator to send a new one.");
        setStatus("error");
        return;
      }

      if (data.user.app_metadata?.account_origin !== "sponsored_giveaway_sponsor") {
        await supabase.auth.signOut();
        setError("This link is not valid for the sponsor account. Ask the TRC administrator for a new link.");
        setStatus("error");
        return;
      }

      setUsername(String(data.user.user_metadata?.username ?? ""));
      setStatus("ready");
    }

    void verifySetupLink().catch(() => {
      if (!cancelled) {
        setError("We could not verify this link. Please try opening it again or request a new one from the TRC administrator.");
        setStatus("error");
      }
    });

    return () => {
      cancelled = true;
    };
  }, [linkType, supabase, tokenHash]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");

    if (password.length < 8) {
      setError("Choose a password with at least 8 characters.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords do not match.");
      return;
    }

    setStatus("verifying");
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      setError(updateError.message || "Your password could not be saved. Please try again.");
      setStatus("ready");
      return;
    }

    await supabase.auth.signOut();
    setPassword("");
    setConfirmPassword("");
    setStatus("done");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#080d19] px-4 py-10 text-white">
      <section className="trc-sheet w-full max-w-lg rounded-2xl border border-white/10 p-6 shadow-2xl sm:p-8">
        <div className="mb-6">
          <div className="text-xs font-bold uppercase tracking-[0.22em] text-amber-300">The Remnant Clan</div>
          <h1 className="mt-2 font-display text-2xl font-bold">Set your TRC password</h1>
          <p className="mt-2 text-sm text-zinc-400">Choose a password for your sponsor account. Your TRC username stays the same.</p>
        </div>

        {status === "verifying" ? (
          <div role="status" className="rounded-xl border border-white/10 bg-black/20 p-4 text-sm text-zinc-300">
            Checking your secure password setup link…
          </div>
        ) : null}

        {status === "error" ? (
          <div role="alert" className="space-y-4 rounded-xl border border-rose-400/30 bg-rose-400/10 p-4 text-sm text-rose-100">
            <p>{error}</p>
            <Link href="/auth?mode=login" className="inline-flex min-h-10 items-center rounded-lg border border-white/20 px-4 font-bold text-white underline underline-offset-4">
              Go to TRC sign in
            </Link>
          </div>
        ) : null}

        {status === "ready" ? (
          <form onSubmit={handleSubmit} className="space-y-4">
            {username ? (
              <div className="rounded-xl border border-amber-300/25 bg-amber-300/5 p-4 text-sm">
                <div className="text-xs text-zinc-400">Your TRC username</div>
                <div className="mt-1 break-all font-bold text-amber-200">{username}</div>
                <p className="mt-2 text-xs text-zinc-400">Use this username with the password you are about to choose when signing in.</p>
              </div>
            ) : null}
            <label className="block space-y-2 text-sm">
              <span className="font-semibold text-zinc-200">New password</span>
              <input
                required
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="trc-field min-h-12 w-full"
                placeholder="At least 8 characters"
              />
            </label>
            <label className="block space-y-2 text-sm">
              <span className="font-semibold text-zinc-200">Confirm new password</span>
              <input
                required
                type="password"
                autoComplete="new-password"
                minLength={8}
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className="trc-field min-h-12 w-full"
                placeholder="Enter the same password again"
              />
            </label>
            {error ? <p role="alert" className="text-sm text-rose-300">{error}</p> : null}
            <button type="submit" className="trc-gold-btn min-h-12 w-full rounded-xl px-4 text-sm font-bold">
              Save my password
            </button>
          </form>
        ) : null}

        {status === "done" ? (
          <div role="status" className="space-y-4 rounded-xl border border-emerald-400/25 bg-emerald-400/5 p-4">
            <p className="text-sm font-bold text-emerald-200">Your TRC password has been set.</p>
            {username ? <p className="text-sm text-zinc-200">Your username is <strong className="text-amber-200">{username}</strong>.</p> : null}
            <p className="text-sm text-zinc-400">You can now sign in with that username and your new password.</p>
            <Link href="/auth?mode=login" className="trc-gold-btn inline-flex min-h-11 w-full items-center justify-center rounded-xl px-4 text-sm font-bold">
              Continue to TRC sign in
            </Link>
          </div>
        ) : null}
      </section>
    </main>
  );
}

export default function SetPasswordPage() {
  return (
    <Suspense fallback={<main className="flex min-h-screen items-center justify-center bg-[#080d19] px-4 text-sm text-zinc-300">Loading secure setup…</main>}>
      <SetPasswordContent />
    </Suspense>
  );
}
