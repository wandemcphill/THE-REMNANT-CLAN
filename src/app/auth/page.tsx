"use client";

import { PageFrame } from "@/components/layout/PageChrome";

import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ShieldCheck,
  ChevronDown,
  ChevronUp,
  Lock,
  User,
  Gift,
  ImagePlus,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { MONTH_NAMES, usernameToInternalAuthEmail } from "@/lib/clan-config";
import {
  COUNTRIES_AND_DIASPORA,
  NIGERIAN_STATES_OF_ORIGIN,
  normalizeCountryLabel,
} from "@/lib/geography";
import { uploadClanMedia } from "@/lib/upload-media";
import { TrcLogo } from "@/components/brand/TrcLogo";
import { REFERRAL_STORAGE_KEY } from "@/components/referrals/ReferralTracker";
import { destinationName, safeNextPath } from "@/lib/presentation";
import { StaffResetPanel } from "@/components/auth/StaffResetPanel";

export default function AuthPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-lg py-10 text-sm text-zinc-300">
          Opening sign in…
        </div>
      }
    >
      <AuthCard />
    </Suspense>
  );
}

function AuthCard() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const nextPath = safeNextPath(searchParams.get("next"));
  const requestedMode = searchParams.get("mode");
  const [mode, setMode] = useState<"register" | "login">(
    requestedMode === "register"
      ? "register"
      : requestedMode === "login" || nextPath
        ? "login"
        : "register"
  );
  const [showOptional, setShowOptional] = useState(false);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [tiktokHandle, setTiktokHandle] = useState("");
  const [city, setCity] = useState("");
  const [country, setCountry] = useState("Nigeria");
  const [stateOfOrigin, setStateOfOrigin] = useState("");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [birthDay, setBirthDay] = useState("");
  const [birthMonth, setBirthMonth] = useState("");
  const [bio, setBio] = useState("");
  const [socialLink, setSocialLink] = useState("");
  const [referralCode, setReferralCode] = useState("");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const fromUrl = searchParams.get("ref")?.trim().replace(/^@/, "");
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
  }, [searchParams]);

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

        const normalizedCountry = normalizeCountryLabel(country.trim() || "Nigeria");

        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: internalEmail,
          password,
          options: {
            data: {
              username: cleanUsername,
              display_name: displayName.trim() || cleanUsername,
              tiktok_handle: tiktokHandle.trim() || `@${cleanUsername}`,
              city: city.trim() || null,
              country: normalizedCountry,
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

        if (data.user) {
          let uploadedAvatarUrl: string | undefined;
          if (avatarFile) {
            try {
              const up = await uploadClanMedia(avatarFile, "avatar");
              uploadedAvatarUrl = up.url;
            } catch {
              // Non-fatal: user can upload avatar later from Dashboard
            }
          }

          const profilePatch: Record<string, unknown> = {
            country: normalizedCountry,
          };
          if (stateOfOrigin.trim()) {
            profilePatch.state_of_origin = stateOfOrigin.trim();
          }
          if (socialLink.trim()) {
            profilePatch.social_links = { website: socialLink.trim() };
          }
          if (uploadedAvatarUrl) {
            profilePatch.avatar_url = uploadedAvatarUrl;
          }

          await supabase
            .from("profiles")
            .update(profilePatch)
            .eq("id", data.user.id);

          // Mandatory free subscription to official MUMCY IMISI (also DB-triggered)
          await supabase.rpc("trc_ensure_official_platform_follow", {
            p_user_id: data.user.id,
          });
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

      router.push(nextPath || "/");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <PageFrame width="auth">
      <div className="trc-card-glow rounded-3xl p-6 sm:p-8">
        <div className="flex flex-col items-center text-center mb-6">
          <TrcLogo size="lg" showWordmark={false} />
          <h1 className="mt-4 text-2xl font-extrabold text-white">
            {mode === "register"
              ? "Join The Remnant Clan (TRC)"
              : "Welcome Back to TRC HQ"}
          </h1>
          <p className="mt-1.5 text-sm text-zinc-300 max-w-sm">
            Password reset uses a staff-approved code. @members.theremnantclan.local cannot receive email.
          </p>
          <p className="mt-1.5 text-sm text-zinc-300 max-w-sm">
            {mode === "login" ? (
              <>
                Sign in to open {destinationName(nextPath) || "your account"}.
                Password reset uses a staff-approved code. @members.theremnantclan.local cannot receive email.
              </>
            ) : nextPath ? (
              <>
                Create a username and password to continue to{" "}
                {destinationName(nextPath)}.
              </>
            ) : (
              <>Username and password only. No email or phone number.</>
            )}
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
                placeholder="Referrer username (+25 Bonus Points)"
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

                  <div>
                    <label className="block text-[11px] text-zinc-400 mb-1">
                      Profile Photo File (Optional)
                    </label>
                    <label className="flex items-center justify-between gap-2 rounded-lg border border-dashed border-amber-400/35 bg-black/50 hover:border-amber-400 px-3 py-2 text-xs text-zinc-200 cursor-pointer">
                      <span className="inline-flex items-center gap-1.5 truncate">
                        <ImagePlus className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                        <span className="truncate">
                          {avatarFile
                            ? `Selected: ${avatarFile.name}`
                            : "Upload Profile Photo From Device"}
                        </span>
                      </span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={(e) => setAvatarFile(e.target.files?.[0] || null)}
                        className="hidden"
                      />
                    </label>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        Country Based In
                      </label>
                      <select
                        value={country}
                        onChange={(e) => setCountry(e.target.value)}
                        className="w-full rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
                      >
                        {COUNTRIES_AND_DIASPORA.map((c) => (
                          <option key={c.code} value={c.name}>
                            {c.flag} {c.name}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        City / State Living In
                      </label>
                      <input
                        type="text"
                        value={city}
                        onChange={(e) => setCity(e.target.value)}
                        placeholder="e.g. Lagos / London / Toronto"
                        className="w-full rounded-lg border border-white/10 bg-black/50 px-3 py-2 text-xs text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] text-zinc-400 mb-1">
                        State of Origin
                      </label>
                      <select
                        value={stateOfOrigin}
                        onChange={(e) => setStateOfOrigin(e.target.value)}
                        className="w-full rounded-lg border border-white/10 bg-zinc-950 px-3 py-2 text-xs text-white"
                      >
                        <option value="">Select Origin</option>
                        {NIGERIAN_STATES_OF_ORIGIN.map((s) => (
                          <option key={s} value={s}>
                            {s}
                          </option>
                        ))}
                      </select>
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

        {mode === "register" && (
          <div className="mt-5 flex items-center justify-center gap-2 text-sm text-zinc-400">
            <ShieldCheck className="h-4 w-4 text-emerald-400 shrink-0" />
            <span>No email or phone number is collected.</span>
          </div>
        )}
      </div>
      <StaffResetPanel />
    </PageFrame>
  );
}
