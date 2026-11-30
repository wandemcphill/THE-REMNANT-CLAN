"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ShieldCheck, Sparkles, ChevronDown, ChevronUp, Lock, User, Gift } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { MONTH_NAMES, usernameToInternalAuthEmail } from "@/lib/clan-config";
import { TrcLogo } from "@/components/brand/TrcLogo";
import { REFERRAL_STORAGE_KEY } from "@/components/referrals/ReferralTracker";

export default function AuthPage() {
  const router = useRouter();
  const [mode, setMode] = useState<"register" | "login">("register");
  const [showOptional, setShowOptional] = useState(false);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [tiktokHandle, setTiktokHandle] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("Nigeria");
  const [birthDay, setBirthDay] = useState("");
  const [birthMonth, setBirthMonth] = useState("");
  const [bio, setBio] = useState("");
  const [socialLink, setSocialLink] = useState("");
  const [referralCode, setReferralCode] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get("ref")?.trim().replace(/^@/, "");
      if (fromUrl) {
        setReferralCode(fromUrl);
        localStorage.setItem(REFERRAL_STORAGE_KEY, fromUrl);
      } else {
        const stored = localStorage.getItem(REFERRAL_STORAGE_KEY);
        if (stored) setReferralCode(stored);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    const cleanUsername = username.trim().replace(/^@/, "");
    if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(cleanUsername)) {
      setError("Username must be 3–32 characters (letters, numbers, _, ., -).");
      return;
    }
    if (password.length < 6) {
      setError("Password must be at least 6 characters.");
      return;
    }

    setLoading(true);
    const supabase = createClient();
    const internalEmail = usernameToInternalAuthEmail(cleanUsername);

    try {
      if (mode === "register") {
        // Check if username already exists
        const { data: existing } = await supabase
          .from("profiles")
          .select("id")
          .ilike("username", cleanUsername)
          .maybeSingle();

        if (existing) {
          throw new Error("That username is already registered in The Remnant Clan.");
        }

        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: internalEmail,
          password,
          options: {
            data: {
              username: cleanUsername,
              display_name: displayName.trim() || cleanUsername,
              tiktok_handle: tiktokHandle.trim() || `@${cleanUsername}`,
              city: city.trim() || null,
              country: country.trim() || "Nigeria",
              bio: bio.trim() || null,
              birth_day: birthDay || null,
              birth_month: birthMonth || null,
            },
          },
        });

        if (signUpErr) throw signUpErr;

        if (!data.session) {
          const { error: signInErr } = await supabase.auth.signInWithPassword({
            email: internalEmail,
            password,
          });
          if (signInErr) throw signInErr;
        }

        if (socialLink.trim() && data.user) {
          await supabase
            .from("profiles")
            .update({ social_links: { website: socialLink.trim() } })
            .eq("id", data.user.id);
        }

        const cleanRef = referralCode.trim().replace(/^@/, "");
        if (cleanRef && cleanRef.toLowerCase() !== cleanUsername.toLowerCase()) {
          await supabase.rpc("claim_referral_code", {
            p_referrer_username: cleanRef,
          });
          try {
            localStorage.removeItem(REFERRAL_STORAGE_KEY);
          } catch {
            // Ignore
          }
        }
      } else {
        const { error: loginErr } = await supabase.auth.signInWithPassword({
          email: internalEmail,
          password,
        });
        if (loginErr) {
          throw new Error("Invalid username or password.");
        }
      }

      router.push("/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-lg py-6">
      <div className="trc-card-glow rounded-3xl p-6 sm:p-8">
        <div className="flex flex-col items-center text-center mb-6">
          <TrcLogo size="lg" showWordmark={false} />
          <h1 className="mt-4 text-2xl font-extrabold text-white">
            {mode === "register"
              ? "Join The Remnant Clan (TRC)"
              : "Welcome Back to TRC HQ"}
          </h1>
          <p className="mt-1.5 text-xs text-zinc-400 max-w-sm">
            Minimal privacy-first registration: <strong className="text-amber-300">Username + Password only</strong>. No email, phone number, or external social login required.
          </p>
        </div>

        <div className="grid grid-cols-2 rounded-xl bg-black/50 p-1 border border-white/10 mb-6">
          <button
            type="button"
            onClick={() => {
              setMode("register");
              setError(null);
            }}
            className={`rounded-lg py-2 text-xs font-bold transition cursor-pointer ${
              mode === "register"
                ? "bg-amber-400 text-black"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            Minimal Registration
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("login");
              setError(null);
            }}
            className={`rounded-lg py-2 text-xs font-bold transition cursor-pointer ${
              mode === "login"
                ? "bg-amber-400 text-black"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            Member Sign In
          </button>
        </div>

        {error && (
          <div className="mb-4 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-200">
            {error}
          </div>
        )}

        {mode === "register" && referralCode && (
          <div className="mb-4 flex items-center gap-2.5 rounded-xl border border-emerald-400/40 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200">
            <Gift className="h-4 w-4 text-emerald-300 shrink-0" />
            <span>
              Invited by <strong>@{referralCode.replace(/^@/, "")}</strong> —{" "}
              <strong className="text-amber-300">+25 Bonus Clan Points</strong>{" "}
              will be added to your account!
            </span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
              Clan / TikTok Username *
            </label>
            <div className="relative">
              <User className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
              <input
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="e.g. adewale_lagos"
                className="w-full rounded-xl border border-white/15 bg-black/50 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
              Password *
            </label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimum 6 characters"
                className="w-full rounded-xl border border-white/15 bg-black/50 pl-10 pr-4 py-2.5 text-sm text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
              />
            </div>
          </div>

          {mode === "register" && (
            <div>
              <label className="block text-xs font-semibold text-zinc-300 mb-1.5">
                Invited By (Optional Referral Username)
              </label>
              <input
                type="text"
                value={referralCode}
                onChange={(e) => setReferralCode(e.target.value)}
                placeholder="e.g. mumcyimisi (+25 Bonus Points)"
                className="w-full rounded-xl border border-white/15 bg-black/50 px-4 py-2.5 text-xs text-white placeholder:text-zinc-500 focus:border-amber-400 focus:outline-none"
              />
            </div>
          )}

          {mode === "register" && (
            <div className="pt-1">
              <button
                type="button"
                onClick={() => setShowOptional(!showOptional)}
                className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-xs font-semibold text-zinc-300 hover:text-amber-300 cursor-pointer"
              >
                <span>Optional Profile Details (Birthday, City, Bio, Links)</span>
                {showOptional ? (
                  <ChevronUp className="h-4 w-4" />
                ) : (
                  <ChevronDown className="h-4 w-4" />
                )}
              </button>

              {showOptional && (
                <div className="mt-3 space-y-3 rounded-2xl border border-white/10 bg-black/35 p-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        Display Name
                      </label>
                      <input
                        type="text"
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        placeholder="How your name appears"
                        className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        TikTok Handle
                      </label>
                      <input
                        type="text"
                        value={tiktokHandle}
                        onChange={(e) => setTiktokHandle(e.target.value)}
                        placeholder="@yourtiktok"
                        className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-white"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        Birthday (Day)
                      </label>
                      <select
                        value={birthDay}
                        onChange={(e) => setBirthDay(e.target.value)}
                        className="w-full rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
                      >
                        <option value="">Day</option>
                        {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
                          <option key={d} value={d}>
                            {d}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        Birthday (Month)
                      </label>
                      <select
                        value={birthMonth}
                        onChange={(e) => setBirthMonth(e.target.value)}
                        className="w-full rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
                      >
                        <option value="">Month</option>
                        {MONTH_NAMES.map((m, idx) => (
                          <option key={m} value={idx + 1}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        City / State
                      </label>
                      <input
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="e.g. Lagos / London"
                        className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        Country
                      </label>
                      <input
                        type="text"
                        value={country}
                        onChange={(e) => setCountry(e.target.value)}
                        placeholder="Nigeria"
                        className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-white"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      Short Bio
                    </label>
                    <textarea
                      rows={2}
                      value={bio}
                      onChange={(e) => setBio(e.target.value)}
                      placeholder="Tell the Clan about yourself..."
                      className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-white"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      Social / Business Link
                    </label>
                    <input
                      type="url"
                      value={socialLink}
                      onChange={(e) => setSocialLink(e.target.value)}
                      placeholder="https://..."
                      className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full trc-gold-btn rounded-xl py-3 text-sm font-extrabold disabled:opacity-60 cursor-pointer"
          >
            {loading
              ? "Please wait..."
              : mode === "register"
              ? "Create My TRC Account (+50 Points & 1 Raffle Ticket)"
              : "Sign In to The Remnant Clan"}
          </button>
        </form>

        <div className="mt-5 flex items-center justify-center gap-2 text-[11px] text-zinc-400">
          <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>Zero email or phone collection · Instant Clan Passport issued</span>
        </div>

        <div className="mt-4 rounded-xl border border-amber-400/20 bg-amber-400/5 p-3 text-[11px] text-zinc-300">
          <div className="font-bold text-amber-300 flex items-center gap-1 mb-1">
            <Sparkles className="h-3.5 w-3.5" /> Founder &amp; Leadership Test Accounts
          </div>
          <p className="text-zinc-400 leading-relaxed">
            Founder: <code className="text-amber-200">mumcyimisi</code> /{" "}
            <code className="text-amber-200">RemnantClan2026!</code> · Chief Mod:{" "}
            <code className="text-amber-200">chiefmod_ade</code> /{" "}
            <code className="text-amber-200">RemnantMod2026!</code> · Gifter:{" "}
            <code className="text-amber-200">gifter_bayo</code> /{" "}
            <code className="text-amber-200">RemnantVip2026!</code>
          </p>
        </div>
      </div>
    </div>
  );
}
