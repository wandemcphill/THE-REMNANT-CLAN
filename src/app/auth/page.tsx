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
import {
  escapePostgresLikePattern,
  resolveAuthIdentifier,
  validateAuthCredentials,
  usernameBaseFromEmail,
} from "@/lib/auth/auth-credentials";
import { friendlyAuthError } from "@/lib/auth/auth-messages";
import {
  classifyAuthFunnelError,
  getAuthFunnelSessionId,
  recordAuthFunnelEvent,
} from "@/lib/auth/auth-funnel";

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
  const [notice, setNotice] = useState<string | null>(null);
  const [formStarted, setFormStarted] = useState<"signup" | "login" | null>(null);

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

  useEffect(() => {
    void recordAuthFunnelEvent("page_view", mode === "register" ? "signup" : "login");
  }, [mode]);

  useEffect(() => {
    if (searchParams.get("auth_error") === "email_confirmation_failed") {
      setError("We could not confirm that email link. Request a fresh sign-up link or contact TRC support.");
    }
  }, [searchParams]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setError(null);
    setNotice(null);

    const flow = mode === "register" ? "signup" : "login";
    const registrationIdentifier =
      mode === "register" ? resolveAuthIdentifier(username) : null;
    const loginIdentifier =
      mode === "login" ? resolveAuthIdentifier(username) : null;
    const initialIdentifierKind =
      mode === "register"
        ? registrationIdentifier?.ok ? registrationIdentifier.kind : undefined
        : loginIdentifier?.ok ? loginIdentifier.kind : undefined;

    void recordAuthFunnelEvent("attempted", flow, {
      identifierKind: initialIdentifierKind,
    });

    if (mode === "register") {
      if (!registrationIdentifier?.ok) {
        void recordAuthFunnelEvent("failed", "signup", {
          errorCode: "identifier_invalid",
        });
        setError(registrationIdentifier?.error ?? "Enter a valid TRC username or email address.");
        return;
      }

      const contactEmail =
        registrationIdentifier.kind === "email" ? registrationIdentifier.value : "";
      let cleanUsername = registrationIdentifier.value;

      setLoading(true);
      const supabase = createClient();

      try {
        if (contactEmail) {
          // Email is the sole identifier entered by the visitor. Generate their
          // public TRC username from the email local-part and add a suffix if
          // that public username is already in use.
          const baseUsername = usernameBaseFromEmail(contactEmail);
          let availableUsername: string | null = null;
          for (let suffix = 1; suffix <= 1000; suffix += 1) {
            const candidate =
              suffix === 1
                ? baseUsername
                : `${baseUsername.slice(0, 32 - String(suffix).length - 1)}-${suffix}`;
            const { data: existing, error: existingError } = await supabase
              .from("profiles")
              .select("id")
              .ilike("username", escapePostgresLikePattern(candidate))
              .maybeSingle();
            if (existingError) throw existingError;
            if (!existing) {
              availableUsername = candidate;
              break;
            }
          }
          if (!availableUsername) {
            throw new Error("We couldn't generate an available TRC username for this email. Please contact support.");
          }
          cleanUsername = availableUsername;
        } else {
          const credentials = validateAuthCredentials({
            username: registrationIdentifier.value,
            password,
          });
          if (!credentials.ok) {
            void recordAuthFunnelEvent("failed", "signup", {
              identifierKind: "username",
              errorCode: credentials.code,
            });
            setError(credentials.error);
            return;
          }
          cleanUsername = credentials.username;

          const { data: existing, error: existingError } = await supabase
            .from("profiles")
            .select("id")
            .ilike("username", escapePostgresLikePattern(cleanUsername))
            .maybeSingle();
          if (existingError) throw existingError;
          if (existing) {
            throw new Error("That username is already registered in The Remnant Clan.");
          }
        }

        // Keep the same minimum password rule for either identifier type.
        if ([...password].length < 6) {
          throw new Error("Password must contain at least 6 characters. Letters, words, numbers or a mix are accepted.");
        }

        const internalEmail = usernameToInternalAuthEmail(cleanUsername);

        const normalizedCountry = normalizeCountryLabel(country.trim() || "Nigeria");
        const cleanRef = referralCode.trim().replace(/^@/, "");
        let emailRedirectTo: string | undefined;

        if (contactEmail) {
          const callbackUrl = new URL("/auth/callback", window.location.origin);
          callbackUrl.searchParams.set("next", nextPath || "/");
          const funnelSessionId = getAuthFunnelSessionId();
          if (funnelSessionId) callbackUrl.searchParams.set("sid", funnelSessionId);
          emailRedirectTo = callbackUrl.toString();
        }

        const { data, error: signUpErr } = await supabase.auth.signUp({
          email: contactEmail || internalEmail,
          password,
          options: {
            ...(emailRedirectTo ? { emailRedirectTo } : {}),
            data: {
              username: cleanUsername,
              display_name: displayName.trim() || cleanUsername,
              tiktok_handle: tiktokHandle.trim() || `@${cleanUsername}`,
              city: city.trim() || null,
              country: normalizedCountry,
              bio: bio.trim() || null,
              birth_day: birthDay || null,
              birth_month: birthMonth || null,
              state_of_origin: stateOfOrigin.trim() || null,
              social_link: socialLink.trim() || null,
              referral_username: cleanRef || null,
            },
          },
        });

        if (signUpErr) throw signUpErr;

        // Supabase may return an obfuscated user with no identities when this
        // address is already attached to another account. Do not tell the visitor
        // a new TRC account was created when no new identity was added.
        if (
          contactEmail &&
          data.user &&
          Array.isArray(data.user.identities) &&
          data.user.identities.length === 0
        ) {
          void recordAuthFunnelEvent("failed", "signup", {
            identifierKind: "email",
            errorCode: "email_already_registered",
          });
          setError(
            "We couldn't start a new TRC account with that email. It may already be linked to an account. Sign in with it, or use another email address."
          );
          return;
        }

        // Real email addresses use Supabase's confirmation flow. The database
        // trigger already creates the member profile; no browser session exists
        // until the user confirms the email and returns through /auth/callback.
        if (!data.session && contactEmail) {
          void recordAuthFunnelEvent("pending_verification", "signup", {
            identifierKind: "email",
          });
          setNotice(
            `We created your TRC account and sent a confirmation link to your email. Open that link to activate your account. Your TRC username is @${cleanUsername}; afterwards you can sign in with either that username or your email.${avatarFile ? " You can add your profile photo after confirming your email." : ""}`
          );
          try {
            localStorage.removeItem(REFERRAL_STORAGE_KEY);
          } catch {
            // Ignore storage errors
          }
          return;
        }

        if (!data.session) {
          const { data: signInData, error: signInErr } =
            await supabase.auth.signInWithPassword({
              email: internalEmail,
              password,
            });
          if (signInErr || !signInData.session) {
            throw new Error(
              "Your TRC account was created, but automatic sign-in could not finish. Switch to Sign In and use the same username and password. Do not create another account."
            );
          }
        }

        if (!data.user) {
          throw new Error(
            "TRC could not confirm that your account was created. Please try again."
          );
        }

        // The account and session are now established. Do not make optional
        // profile enrichment, avatar uploads, referral claims, or analytics
        // delay the first navigation into TRC.
        const createdUserId = data.user.id;
        void (async () => {
          const profilePatch: Record<string, unknown> = {
            country: normalizedCountry,
          };
          if (stateOfOrigin.trim()) {
            profilePatch.state_of_origin = stateOfOrigin.trim();
          }
          if (socialLink.trim()) {
            profilePatch.social_links = { website: socialLink.trim() };
          }

          if (avatarFile) {
            try {
              const uploaded = await uploadClanMedia(avatarFile, "avatar");
              profilePatch.avatar_url = uploaded.url;
            } catch {
              // Avatar upload is optional; members can add it later.
            }
          }

          try {
            await supabase
              .from("profiles")
              .update(profilePatch)
              .eq("id", createdUserId);
          } catch {
            // The account is already usable; profile enrichment can be retried later.
          }

          try {
            await supabase.rpc("trc_ensure_official_platform_follow", {
              p_user_id: createdUserId,
            });
          } catch {
            // The profile insert trigger also ensures the official follow.
          }

          if (cleanRef && cleanRef.toLowerCase() !== cleanUsername.toLowerCase()) {
            try {
              await supabase.rpc("claim_referral_code", {
                p_referrer_username: cleanRef,
              });
              localStorage.removeItem(REFERRAL_STORAGE_KEY);
            } catch {
              // Referral attribution must not block a successful registration.
            }
          } else {
            try {
              localStorage.removeItem(REFERRAL_STORAGE_KEY);
            } catch {
              // Ignore storage errors.
            }
          }
        })();

        void recordAuthFunnelEvent("succeeded", "signup", {
          identifierKind: contactEmail ? "email" : "username",
          userId: createdUserId,
        });

        // replace() prevents Back from returning to a completed signup form.
        // Refresh asks the server-rendered shell to read the new auth session.
        router.replace(nextPath || "/");
        router.refresh();
      } catch (err) {
        void recordAuthFunnelEvent("failed", "signup", {
          identifierKind: contactEmail ? "email" : "username",
          errorCode: classifyAuthFunnelError(err),
        });
        setError(friendlyAuthError(err, mode));
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!loginIdentifier?.ok) {
      void recordAuthFunnelEvent("failed", "login", {
        errorCode: "identifier_invalid",
      });
      setError(loginIdentifier?.error ?? "Enter your TRC username or email address.");
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
        body: JSON.stringify({
          identifier: loginIdentifier.value,
          password,
        }),
      });
      const result = (await response.json().catch(() => null)) as
        | { ok?: boolean; code?: string; userId?: string | null }
        | null;

      if (!response.ok || !result?.ok) {
        if (result?.code === "EMAIL_NOT_CONFIRMED") {
          throw new Error("Email not confirmed. Open the confirmation link we sent before signing in.");
        }
        if (result?.code === "USERNAME_LOOKUP_UNAVAILABLE") {
          throw new Error("TRC could not look up that username right now. Please try again shortly.");
        }
        if (result?.code === "AUTH_UNAVAILABLE") {
          throw new Error("TRC sign-in is temporarily unavailable. Please try again.");
        }
        throw new Error("Invalid username or email, or password.");
      }

      await recordAuthFunnelEvent("succeeded", "login", {
        identifierKind: loginIdentifier.kind,
        userId: result?.userId ?? null,
      });
      router.push(nextPath || "/");
      router.refresh();
    } catch (err) {
      void recordAuthFunnelEvent("failed", "login", {
        identifierKind: loginIdentifier.kind,
        errorCode: classifyAuthFunnelError(err),
      });
      setError(
        err instanceof Error
          ? err.message
          : "Unable to sign in. Please check your details and try again."
      );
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
                Built around TikTok LIVE, with one sign-in field for either your TRC username or email.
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
              <span>Sign in with either your TRC username or email</span>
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
                    : "Sign in with your TRC username or email and password."
                  : nextPath && destinationName(nextPath)
                    ? `Create a username and password to continue to ${destinationName(nextPath)}.`
                    : "Register with either a username or an email address, plus a password. You do not need to enter both."}
              </p>
            </div>

            <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-2)] p-1 sm:mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode("register");
                  setError(null);
                  setNotice(null);
                  setFormStarted(null);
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

            {notice ? (
              <StatusBanner
                tone="success"
                title="Email confirmation sent"
                message={notice}
                className="mb-4"
              />
            ) : null}

            {error ? (
              <StatusBanner
                tone="error"
                title={mode === "register" ? "Registration issue" : "Sign-in blocked"}
                message={error}
                className="mb-2"
              />
            ) : null}
            {mode === "register" &&
            error &&
            /already (registered|in use)|already exists|account was created/i.test(error) ? (
              <button
                type="button"
                onClick={() => {
                  setMode("login");
                  setError(null);
                  setNotice(null);
                }}
                className="mb-4 text-sm font-bold text-[var(--trc-blue)] underline underline-offset-4"
              >
                This account may already exist — sign in with these details
              </button>
            ) : null}

            {mode === "register" && referralCode ? (
              <StatusBanner
                tone="success"
                title={`Invited by @${referralCode.replace(/^@/, "")}`}
                message="You receive +25 Welcome Clan Points. Your referrer progresses toward 1,000 Referral TRC for every 10 successful signups."
                className="mb-4"
              />
            ) : null}

            <form
              onSubmit={handleSubmit}
              onFocusCapture={() => {
                const currentFlow = mode === "register" ? "signup" : "login";
                if (formStarted !== currentFlow) {
                  setFormStarted(currentFlow);
                  void recordAuthFunnelEvent("form_started", currentFlow);
                }
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-bold text-[var(--trc-ink-soft)] mb-1.5">
                  {mode === "register" ? "TRC username or email address *" : "TRC username or email address *"}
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
                    placeholder="Enter username or email address"
                    className="trc-field pl-10"
                  />
                </div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-[var(--trc-ink-muted)]">
                  {mode === "register"
                    ? "Choose a username with no spaces (for example, KehindSamson or Kehind_Samson), or enter your email address. If you use email, TRC creates your public username automatically."
                    : "Enter your TRC username or the email address you registered with."}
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
                <span>Your username is your TRC identity. Email is optional and can also be used to sign in.</span>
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
