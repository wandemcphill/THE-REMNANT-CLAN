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
  ImagePlus,
  Eye,
  EyeOff,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { MONTH_NAMES, usernameToInternalAuthEmail } from "@/lib/clan-config";
import {
  NIGERIAN_STATES_OF_ORIGIN,
  normalizeCountryLabel,
} from "@/lib/geography";
import { CitySelect, CountrySelect } from "@/components/ui/LocationPickers";
import { uploadClanMedia } from "@/lib/upload-media";
import { TrcLogo } from "@/components/brand/TrcLogo";
import { REFERRAL_STORAGE_KEY } from "@/components/referrals/ReferralTracker";
import { destinationName, safeNextPath } from "@/lib/presentation";
import { StaffResetPanel } from "@/components/auth/StaffResetPanel";
import { LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";
import { validateAuthCredentials } from "@/lib/auth/auth-credentials";
import { friendlyAuthError } from "@/lib/auth/auth-messages";

export default function AuthPage() {
  return (
    <Suspense
      fallback={
        <PageFrame width="auth">
          <LoadingSkeleton rows={5} className="trc-fade-in" />
        </PageFrame>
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
    requestedMode === "login" ? "login" : "register"
  );
  const [showOptional, setShowOptional] = useState(false);
  const [showReset, setShowReset] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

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

    const credentials = validateAuthCredentials({ username, password });
    if (!credentials.ok) {
      setError(credentials.error);
      return;
    }
    const cleanUsername = credentials.username;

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
      setError(friendlyAuthError(err, mode));
    } finally {
      setLoading(false);
    }
  }

  return (
    <PageFrame width="desk">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left Identity Showcase Panel (Sovereign Editorial Dark Surface) */}
        <aside
          data-surface="dark"
          className="hidden lg:flex lg:col-span-5 flex-col justify-between rounded-2xl border border-white/15 bg-[#121417] trc-texture-studio p-7 text-white shadow-2xl min-h-[540px]"
        >
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-2">
              <TrcLogo size="md" subtitle="DIGITAL HQ" />
              <span className="rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[10px] font-mono font-bold uppercase tracking-wider text-[#2CEAA3]">
                Privacy-First
              </span>
            </div>

            <div className="space-y-2.5 pt-2">
              <p className="text-[11px] font-black uppercase tracking-[0.18em] text-[#FF4D2E]">
                The Remnant Clan · Lagos &amp; Diaspora
              </p>
              <h2 className="font-display text-3xl font-bold leading-tight text-white">
                One username opens Live &amp; Games, Community, and your Coin Wallet.
              </h2>
              <p className="text-sm leading-relaxed text-zinc-300">
                Built around TikTok LIVE without email clutter, phone OTP gates, or intrusive tracking.
              </p>
            </div>

            <div className="rounded-xl border border-white/10 bg-[#1B1F24] p-4 space-y-2.5">
              <div className="flex items-center justify-between text-[11px] font-mono text-zinc-400">
                <span>CLAN SEAL PREVIEW</span>
                <span className="text-[#2CEAA3]">TRC-VERIFIED</span>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-[#1B2A6B] text-xs font-black text-white border border-white/15">
                  TRC
                </div>
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate">Anti-Copy Member Passport</div>
                  <div className="text-[11px] text-zinc-400">Auto-issued serial seal on registration</div>
                </div>
              </div>
            </div>
          </div>

          <ul className="space-y-2.5 border-t border-white/10 pt-5 text-xs text-zinc-300">
            <li className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#2CEAA3] shrink-0" />
              <span>Username + password only — zero email or phone collected</span>
            </li>
            <li className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#2CEAA3] shrink-0" />
              <span>Vote in daily 2:00 PM &amp; 8:00 PM WAT LIVE Box Games</span>
            </li>
            <li className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-[#2CEAA3] shrink-0" />
              <span>Claim daily Promotional TRC &amp; trade on Verified P2P</span>
            </li>
          </ul>
        </aside>

        {/* Right Authentication Surface */}
        <div className="lg:col-span-7">
          <div className="trc-sheet trc-texture-adire rounded-2xl p-5 sm:p-8">
            <div className="mb-5 flex flex-col items-start text-left sm:mb-6">
              <div className="flex items-center gap-3 lg:hidden mb-3">
                <TrcLogo size="md" showWordmark={false} />
                <span className="text-[11px] font-black uppercase tracking-widest text-[var(--trc-blue)]">
                  The Remnant Clan
                </span>
              </div>
              <h1 className="trc-editorial-title text-2xl font-bold text-[var(--trc-ink)] sm:text-3xl">
                {mode === "register"
                  ? "Create your free TRC account"
                  : "Welcome Back to TRC HQ"}
              </h1>
              <p className="mt-1.5 text-sm text-[var(--trc-ink-muted)]">
                {mode === "login"
                  ? destinationName(nextPath)
                    ? `Sign in to open ${destinationName(nextPath)}.`
                    : "Sign in with your TRC username and password."
                  : nextPath && destinationName(nextPath)
                    ? `Create a username and password to continue to ${destinationName(nextPath)}.`
                    : "Start with just a username and password. Add your profile details later."}
              </p>
            </div>

            <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-2)] p-1 sm:mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError(null);
                }}
                className={`min-h-10 cursor-pointer rounded-lg py-2 text-xs font-extrabold transition ${
                  mode === "register"
                    ? "bg-[var(--trc-cta-bg)] text-[var(--trc-cta-ink)] shadow-sm"
                    : "text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)]"
                }`}
              >
                Join Free
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={`min-h-10 cursor-pointer rounded-lg py-2 text-xs font-extrabold transition ${
                  mode === "login"
                    ? "bg-[var(--trc-cta-bg)] text-[var(--trc-cta-ink)] shadow-sm"
                    : "text-[var(--trc-ink-muted)] hover:text-[var(--trc-ink)]"
                }`}
              >
                Sign In
              </button>
            </div>

            {error ? (
              <StatusBanner
                tone="error"
                title={mode === "register" ? "Registration issue" : "Sign-in blocked"}
                message={error}
                className="mb-4"
              />
            ) : null}

            {mode === "register" && referralCode ? (
              <StatusBanner
                tone="success"
                title={`Invited by @${referralCode.replace(/^@/, "")}`}
                message="You receive +25 Welcome Clan Points. Your referrer progresses toward 1,000 Referral TRC for every 10 successful signups."
                className="mb-4"
              />
            ) : null}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-[var(--trc-ink-soft)] mb-1.5">
                  {mode === "register" ? "Choose a TRC username *" : "TRC username *"}
                </label>
                <div className="relative">
                  <User className="absolute left-3.5 top-3.5 h-4 w-4 text-[var(--trc-ink-muted)]" />
                  <input
                    type="text"
                    name="username"
                    required
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    autoComplete="username"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="e.g. adewale_lagos"
                    className="trc-field pl-10"
                  />
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--trc-ink-muted)]">
                  Use 3–32 letters, numbers, dots, underscores or hyphens. No email or phone number needed.
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-[var(--trc-ink-soft)] mb-1.5">
                  {mode === "register" ? "Create a password *" : "Password *"}
                </label>
                <div className="relative">
                  <Lock className="absolute left-3.5 top-3.5 h-4 w-4 text-[var(--trc-ink-muted)]" />
                  <input
                    type={showPassword ? "text" : "password"}
                    name="password"
                    required
                    autoComplete={mode === "register" ? "new-password" : "current-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="trc-field pl-10 pr-12"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((visible) => !visible)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--trc-ink-muted)] hover:bg-[var(--trc-surface-2)] hover:text-[var(--trc-ink)] cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {mode === "register" ? (
                  <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--trc-ink-muted)]">
                    Any password with at least 6 characters is accepted by TRC — use letters, words, numbers or a mix. No uppercase, number or symbol rule.
                  </p>
                ) : null}
              </div>

              {mode === "register" && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setShowOptional(!showOptional)}
                    className="trc-btn-quiet w-full justify-between cursor-pointer"
                  >
                    <span>Add profile details later (optional)</span>
                    {showOptional ? (
                      <ChevronUp className="h-4 w-4" />
                    ) : (
                      <ChevronDown className="h-4 w-4" />
                    )}
                  </button>

                  {showOptional && (
                    <div className="mt-3 space-y-3.5 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-2)]/70 p-4 sm:p-5">
                      <div>
                        <label className="block text-[11px] font-semibold text-[var(--trc-ink-muted)] mb-1">
                          Referral username (optional)
                        </label>
                        <input
                          type="text"
                          value={referralCode}
                          onChange={(e) => setReferralCode(e.target.value)}
                          placeholder="Enter the username of the person who invited you"
                          className="trc-field"
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-[11px] font-semibold text-[var(--trc-ink-muted)] mb-1">
                            Display Name
                          </label>
                          <input
                            type="text"
                            value={displayName}
                            onChange={(e) => setDisplayName(e.target.value)}
                            placeholder="How your name appears"
                            className="trc-field"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[var(--trc-ink-muted)] mb-1">
                            TikTok Handle
                          </label>
                          <input
                            type="text"
                            value={tiktokHandle}
                            onChange={(e) => setTiktokHandle(e.target.value)}
                            placeholder="@yourtiktok"
                            className="trc-field"
                          />
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <label className="block text-[11px] font-semibold text-[var(--trc-ink-muted)] mb-1">
                            Birthday (Day)
                          </label>
                          <select
                            value={birthDay}
                            onChange={(e) => setBirthDay(e.target.value)}
                            className="trc-field"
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
                          <label className="block text-[11px] font-semibold text-[var(--trc-ink-muted)] mb-1">
                            Birthday (Month)
                          </label>
                          <select
                            value={birthMonth}
                            onChange={(e) => setBirthMonth(e.target.value)}
                            className="trc-field"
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
                        <label className="block text-[11px] font-semibold text-[var(--trc-ink-muted)] mb-1">
                          Profile Photo File (Optional)
                        </label>
                        <label className="trc-btn-quiet w-full justify-between cursor-pointer border-dashed">
                          <span className="inline-flex items-center gap-1.5 truncate">
                            <ImagePlus className="h-3.5 w-3.5 text-[var(--trc-blue)] shrink-0" />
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
                          <label className="block text-[11px] font-semibold text-[var(--trc-ink-muted)] mb-1">
                            Country Based In
                          </label>
                          <CountrySelect
                            value={country}
                            onChange={(nextCountry) => {
                              setCountry(nextCountry);
                              setCity("");
                            }}
                            className="trc-field"
                            ariaLabel="Country Based In"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[var(--trc-ink-muted)] mb-1">
                            City / State Living In
                          </label>
                          <CitySelect
                            country={country}
                            value={city}
                            onChange={setCity}
                            className="trc-field"
                            ariaLabel="City or State Living In"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-semibold text-[var(--trc-ink-muted)] mb-1">
                            State of Origin
                          </label>
                          <select
                            value={stateOfOrigin}
                            onChange={(e) => setStateOfOrigin(e.target.value)}
                            className="trc-field"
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
                        <label className="block text-[11px] font-semibold text-[var(--trc-ink-muted)] mb-1">
                          Short Bio
                        </label>
                        <textarea
                          rows={2}
                          value={bio}
                          onChange={(e) => setBio(e.target.value)}
                          placeholder="Tell the Clan about yourself..."
                          className="trc-field"
                        />
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-[var(--trc-ink-muted)] mb-1">
                          Social / Business Link
                        </label>
                        <input
                          type="url"
                          value={socialLink}
                          onChange={(e) => setSocialLink(e.target.value)}
                          placeholder="https://..."
                          className="trc-field"
                        />
                      </div>
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full trc-btn-primary rounded-xl py-3 text-sm font-extrabold disabled:opacity-60 cursor-pointer"
              >
                {loading
                  ? "Please wait..."
                  : mode === "register"
                  ? "Create my free account"
                  : "Sign in"}
              </button>
            </form>

            {mode === "register" && (
              <div className="mt-5 flex items-center justify-center gap-2 text-xs text-[var(--trc-ink-muted)]">
                <ShieldCheck className="h-4 w-4 text-[var(--trc-mint)] shrink-0" />
                <span>Only two things to start: a username and password. No email or phone needed.</span>
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowReset((open) => !open)}
            className="trc-btn-quiet mt-4 w-full justify-between cursor-pointer"
            aria-expanded={showReset}
          >
            <span>Need a reset code?</span>
            {showReset ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </button>
          {showReset ? <StaffResetPanel /> : null}
        </div>
      </div>
    </PageFrame>
  );
}
