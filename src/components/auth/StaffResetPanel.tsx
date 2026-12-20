"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { StatusBanner } from "@/components/ui/StatePrimitives";

export function StaffResetPanel() {
  const [username, setUsername] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);
  const [busy, setBusy] = useState(false);

  async function ask(event: React.FormEvent) {
    event.preventDefault();
    if (!username.trim()) return;
    setBusy(true);
    setNotice(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("request_username_reset", {
        p_username: username.trim(),
      });
      setNotice(
        error
          ? {
              tone: "error",
              message:
                "The reset desk is not ready yet. Ask a moderator to approve your username from the staff desk.",
            }
          : {
              tone: "success",
              message:
                "Request sent. A staff member will approve a code for this username. The code is valid for 15 minutes. Clan addresses cannot receive email.",
            }
      );
    } catch {
      setNotice({
        tone: "error",
        message: "Network error sending reset request. Please try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  async function finish(event: React.FormEvent) {
    event.preventDefault();
    if (!username.trim() || !code.trim() || password.length < 8) {
      setNotice({
        tone: "error",
        message: "Enter your username, 12-character staff code, and a new password (at least 8 characters).",
      });
      return;
    }
    setBusy(true);
    setNotice(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("complete_username_reset", {
        p_username: username.trim(),
        p_code: code.trim(),
        p_password: password,
      });
      if (error) {
        setNotice({ tone: "error", message: error.message });
      } else {
        setPassword("");
        setCode("");
        setNotice({
          tone: "success",
          message: "Password updated. Sign in with your username and the new password.",
        });
      }
    } catch {
      setNotice({
        tone: "error",
        message: "Network error resetting password. Please try again.",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="trc-card mt-6 rounded-2xl p-4" data-password-reset="staff">
      <h2 className="text-base font-extrabold text-[var(--trc-ink)]">Reset a password</h2>
      <p className="mt-1 text-sm text-[var(--trc-ink-muted)]">
        Usernames live on @members.theremnantclan.local, which cannot receive email. A staff member approves a 12-character code that expires after 15 minutes, then you set a new password here.
      </p>
      <form onSubmit={ask} className="mt-3 flex flex-wrap gap-2">
        <input
          required
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          placeholder="Username *"
          className="trc-field !w-auto min-w-40 flex-1"
        />
        <button
          type="submit"
          disabled={busy}
          className="trc-btn-quiet cursor-pointer disabled:opacity-50"
        >
          Ask for a code
        </button>
      </form>
      <form onSubmit={finish} className="mt-3 space-y-2">
        <input
          required
          maxLength={12}
          value={code}
          onChange={(event) => setCode(event.target.value)}
          placeholder="12-character staff code *"
          className="trc-field"
        />
        <input
          required
          minLength={8}
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          placeholder="New password (min 8 characters) *"
          className="trc-field"
        />
        <button
          type="submit"
          disabled={busy}
          className="trc-gold-btn rounded-xl px-4 py-2 text-sm cursor-pointer disabled:opacity-50"
        >
          Set new password
        </button>
      </form>
      {notice && (
        <StatusBanner className="mt-3" tone={notice.tone} message={notice.message} />
      )}
    </section>
  );
}
