"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, User, ShieldCheck, X, Sparkles } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { usernameToInternalAuthEmail } from "@/lib/clan-config";
import { TrcLogo } from "@/components/brand/TrcLogo";
import { REFERRAL_STORAGE_KEY } from "@/components/referrals/ReferralTracker";

interface RegistrationPromptModalProps {
  open: boolean;
  onClose: () => void;
  reason?: string;
}

export function RegistrationPromptModal({
  open,
  onClose,
  reason = "watch full videos, connect with Verified Coin Vendors, enter Giveaways, and join the Help Seeker List",
}: RegistrationPromptModalProps) {
  const router = useRouter();
  const [mode, setMode] = useState<"register" | "login">("register");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [tiktokHandle, setTiktokHandle] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  async function handleQuickAuth(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    const clean = username.trim().replace(/^@/, "");
    if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(clean)) {
      setError("Username must be 3–32 characters (letters, numbers, _, ., -).");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setLoading(true);
    const supabase = createClient();
    const internalEmail = usernameToInternalAuthEmail(clean);

    try {
      if (mode === "register") {
        const { data: existing } = await supabase
          .from("profiles")
          .select("id")
          .ilike("username", clean)
          .maybeSingle();

        if (existing) {
          throw new Error("That username is already registered — switch to Sign In.");
        }

        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: internalEmail,
          password,
          options: {
            data: {
              username: clean,
              display_name: clean,
              tiktok_handle: tiktokHandle.trim() || `@${clean}`,
            },
          },
        });
        if (signUpErr) throw signUpErr;

        if (!data.session) {
          const { error: loginErr } = await supabase.auth.signInWithPassword({
            email: internalEmail,
            password,
          });
          if (loginErr) throw loginErr;
        }

        try {
          const storedRef = localStorage.getItem(REFERRAL_STORAGE_KEY)?.trim().replace(/^@/, "");
          if (storedRef && storedRef.toLowerCase() !== clean.toLowerCase()) {
            await supabase.rpc("claim_referral_code", {
              p_referrer_username: storedRef,
            });
            localStorage.removeItem(REFERRAL_STORAGE_KEY);
          }
        } catch {
          // Ignore
        }
      } else {
        const { error: loginErr } = await supabase.auth.signInWithPassword({
          email: internalEmail,
          password,
        });
        if (loginErr) throw new Error("Invalid username or password.");
      }

      onClose();
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 backdrop-blur-md p-4">
      <div className="trc-card-glow relative w-full max-w-md rounded-3xl p-6 sm:p-7 border border-amber-400/50">
        <button
          type="button"
          onClick={onClose}
          className="absolute right-4 top-4 rounded-full p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex flex-col items-center text-center mb-5">
          <TrcLogo size="sm" showWordmark={false} />
          <span className="mt-3 inline-flex items-center gap-1 rounded-full bg-amber-400/15 border border-amber-400/40 px-3 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-300">
            <Sparkles className="h-3 w-3" /> Free 10-Second Clan Access
          </span>
          <h3 className="mt-2 text-lg sm:text-xl font-black text-white">
            Register to Unlock Full Access
          </h3>
          <p className="mt-1 text-xs text-zinc-300 leading-relaxed">
            Anyone can browse TRC, but you need a free account to{" "}
            <strong className="text-amber-300">{reason}</strong>.
          </p>
        </div>

        <div className="grid grid-cols-2 rounded-xl bg-black/50 p-1 border border-white/10 mb-4">
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setError(null);
            }}
            className={`rounded-lg py-1.5 text-xs font-bold cursor-pointer ${
              mode === "register"
                ? "bg-amber-400 text-black"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            Quick Register
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`rounded-lg py-1.5 text-xs font-bold cursor-pointer ${
              mode === "login"
                ? "bg-amber-400 text-black"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            Sign In
          </button>
        </div>

        {error && (
          <div className="mb-3 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}

        <form onSubmit={handleQuickAuth} className="space-y-3">
          <div className="relative">
            <User className="absolute left-3.5 top-2.5 h-4 w-4 text-zinc-500" />
            <input
              type="text"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Choose Username (no email needed)"
              className="w-full rounded-xl border border-white/15 bg-black/60 pl-10 pr-3.5 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
            />
          </div>

          <div className="relative">
            <Lock className="absolute left-3.5 top-2.5 h-4 w-4 text-zinc-500" />
            <input
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Password (min 6 chars)"
              className="w-full rounded-xl border border-white/15 bg-black/60 pl-10 pr-3.5 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
            />
          </div>

          {mode === "register" && (
            <input
              type="text"
              value={tiktokHandle}
              onChange={(e) => setTiktokHandle(e.target.value)}
              placeholder="Optional TikTok @handle"
              className="w-full rounded-xl border border-white/10 bg-black/45 px-3.5 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
            />
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full trc-gold-btn rounded-xl py-2.5 text-xs font-extrabold cursor-pointer"
          >
            {loading
              ? "Unlocking..."
              : mode === "register"
              ? "Register Free & Continue Instantly"
              : "Sign In & Continue"}
          </button>
        </form>

        <div className="mt-3 flex items-center justify-center gap-1.5 text-[10px] text-zinc-400">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400" />
          <span>No email or phone required · Instant access</span>
        </div>
      </div>
    </div>
  );
}
