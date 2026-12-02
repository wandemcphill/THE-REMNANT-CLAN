"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function StaffResetPanel() {
  const [username, setUsername] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function ask(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const supabase = createClient();
    const { error } = await supabase.rpc("request_username_reset", {
      p_username: username.trim(),
    });
    setBusy(false);
    setMessage(
      error
        ? "The reset desk is not ready yet. Ask a moderator to approve your username from the staff desk."
        : "Request sent. A staff member will approve a code for this username. Clan addresses cannot receive email."
    );
  }

  async function finish(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    const supabase = createClient();
    const { error } = await supabase.rpc("complete_username_reset", {
      p_username: username.trim(),
      p_code: code.trim(),
      p_password: password,
    });
    setBusy(false);
    setMessage(
      error
        ? error.message
        : "Password updated. Sign in with your username and the new password."
    );
    if (!error) setPassword("");
  }

  return (
    <section className="mt-6 rounded-2xl border border-white/10 bg-black/35 p-4" data-password-reset="staff">
      <h2 className="text-base font-extrabold text-white">Reset a password</h2>
      <p className="mt-1 text-sm text-zinc-300">
        Usernames live on @members.theremnantclan.local, which cannot receive email. A staff member approves a code, then you set a new password here.
      </p>
      <form onSubmit={ask} className="mt-3 flex flex-wrap gap-2">
        <input
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          placeholder="Username"
          className="min-w-40 flex-1 rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-sm text-white"
        />
        <button type="submit" disabled={busy} className="rounded-xl border border-amber-400/40 px-3 py-2 text-sm font-semibold text-amber-200">
          Ask for a code
        </button>
      </form>
      <form onSubmit={finish} className="mt-3 space-y-2">
        <input
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="Staff code"
          className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-sm text-white"
        />
        <input
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="New password"
          className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-sm text-white"
        />
        <button type="submit" disabled={busy} className="trc-gold-btn rounded-xl px-4 py-2 text-sm">
          Set new password
        </button>
      </form>
      {message && <p className="mt-3 text-sm text-zinc-200">{message}</p>}
    </section>
  );
}
