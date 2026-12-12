"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  IdCard,
  ShieldCheck,
  Sparkles,
  RotateCw,
  Upload,
  Save,
  Award,
  Copy,
  Check,
  ExternalLink,
} from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { uploadClanMedia } from "@/lib/upload-media";
import { AvatarCropModal } from "@/components/profile/AvatarCropModal";
import type { Profile } from "@/types/database";
import { MONTH_NAMES, ROLE_META } from "@/lib/clan-config";
import { AntiCopySealStudio } from "@/components/brand/AntiCopySealStudio";
import { TrcLogo } from "@/components/brand/TrcLogo";
import { ProfileSocialEditor } from "@/components/profile/ProfileSocialEditor";
import { CitySelect, CountrySelect } from "@/components/ui/LocationPickers";
import { normalizeCountryLabel } from "@/lib/geography";

export function ClanPassportClient({ profile }: { profile: Profile }) {
  const router = useRouter();
  const [flipped, setFlipped] = useState(false);

  const [displayName, setDisplayName] = useState(profile.display_name);
  const [tiktokHandle, setTiktokHandle] = useState(profile.tiktok_handle || "");
  const [city, setCity] = useState(profile.city || "");
  const [country, setCountry] = useState(profile.country || "Nigeria");
  const [birthDay, setBirthDay] = useState(
    profile.birth_day ? String(profile.birth_day) : ""
  );
  const [birthMonth, setBirthMonth] = useState(
    profile.birth_month ? String(profile.birth_month) : ""
  );
  const [bio, setBio] = useState(profile.bio || "");
  const [businessName, setBusinessName] = useState(profile.business_name || "");
  const [businessDesc, setBusinessDesc] = useState(
    profile.business_description || ""
  );
  const [websiteUrl, setWebsiteUrl] = useState(
    profile.social_links?.website || ""
  );
  const [avatarUrl, setAvatarUrl] = useState(profile.avatar_url || "");
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);
  const [uploadProgress, setUploadProgress] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copiedVerify, setCopiedVerify] = useState(false);

  function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setErrorMsg(null);
    setPendingCropFile(file);
  }

  async function handleConfirmPassportCrop(croppedFile: File) {
    setSaving(true);
    setErrorMsg(null);
    setSavedMsg(null);
    setUploadProgress(5);
    try {
      const uploaded = await uploadClanMedia(croppedFile, "avatar", {
        persistProfile: true,
        onProgress: (pct) => setUploadProgress(pct),
      });
      const res = await fetch("/api/profile/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatar_url: uploaded.url }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        throw new Error(body.error || "Could not save profile photo");
      }
      setAvatarUrl(uploaded.url);
      setPendingCropFile(null);
      setSavedMsg("Profile photo cropped & published across all TRC games and profiles!");
      router.refresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not upload profile photo");
      setPendingCropFile(null);
    } finally {
      setSaving(false);
      setUploadProgress(null);
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setSavedMsg(null);
    const supabase = createClient();

    const { error } = await supabase
      .from("profiles")
      .update({
        display_name: displayName.trim() || profile.username,
        tiktok_handle: tiktokHandle.trim() || null,
        avatar_url: avatarUrl || null,
        city: city.trim() || null,
        country: country.trim() || null,
        birth_day: birthDay ? parseInt(birthDay, 10) : null,
        birth_month: birthMonth ? parseInt(birthMonth, 10) : null,
        bio: bio.trim() || null,
        business_name: businessName.trim() || null,
        business_description: businessDesc.trim() || null,
        social_links: {
          ...profile.social_links,
          website: websiteUrl.trim() || undefined,
        },
      })
      .eq("id", profile.id);

    setSaving(false);
    if (error) {
      setErrorMsg(error.message);
      return;
    }
    setSavedMsg("Clan Passport & Profile updated!");
    router.refresh();
  }

  return (
    <div className="space-y-8">
      <AvatarCropModal
        file={pendingCropFile}
        onCancel={() => setPendingCropFile(null)}
        onConfirm={handleConfirmPassportCrop}
      />
      {errorMsg ? (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-200">
          {errorMsg}
        </div>
      ) : null}
      {uploadProgress !== null ? (
        <div className="rounded-2xl border border-amber-400/35 bg-amber-400/10 px-4 py-2.5 text-xs text-amber-100">
          Uploading &amp; optimizing photo… {uploadProgress}%
        </div>
      ) : null}
      {/* Header + 3D Interactive Clan Passport */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-6 space-y-3">
          <div className="trc-eyebrow inline-flex items-center gap-1.5">
            <IdCard className="h-3.5 w-3.5" /> Official Digital Identity
          </div>
          <h1 className="trc-editorial-title text-2xl font-bold text-[var(--trc-ink)] sm:text-4xl">
            The Remnant Clan Passport
          </h1>
          <p className="text-xs sm:text-sm text-[var(--trc-ink-soft)] leading-relaxed">
            Your cryptographic Clan identity card, loyalty rank, collectible badges, and anti-copy TRC seal credentials. Tap your passport card to flip and inspect your verification seal.
          </p>

          <div className="flex flex-wrap gap-2 pt-2">
            {(profile.badges || []).map((badge, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1 rounded-full bg-[var(--trc-blue-soft)] border border-[var(--trc-border-strong)] px-3 py-1 text-xs font-bold text-[var(--trc-blue)]"
              >
                <Award className="h-3.5 w-3.5" /> {badge}
              </span>
            ))}
          </div>
        </div>

        {/* 3D Flip Holographic Seal Passport Card */}
        <div className="lg:col-span-6 flex flex-col items-center">
          <div
            role="button"
            tabIndex={0}
            aria-pressed={flipped}
            aria-label="Flip Clan Passport card to inspect verification seal"
            onClick={() => setFlipped(!flipped)}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                setFlipped((prev) => !prev);
              }
            }}
            className="w-full max-w-md h-64 perspective-1000 cursor-pointer rounded-2xl"
          >
            <div
              className={`relative w-full h-full transition-transform duration-700 preserve-3d ${
                flipped ? "rotate-y-180" : ""
              }`}
            >
              {/* Front Face (Holographic Seal Laminate) */}
              <div
                data-surface="dark"
                className="trc-passport-foil absolute inset-0 backface-hidden rounded-2xl p-6 flex flex-col justify-between border border-white/20 text-white shadow-2xl overflow-hidden"
              >
                <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-[#FF4D2E]/20 blur-2xl" />
                <div className="flex items-center justify-between gap-2 relative z-10">
                  <TrcLogo size="sm" subtitle="CLAN PASSPORT" />
                  <span className="rounded-lg bg-white/10 border border-white/20 px-2.5 py-1 text-[10px] font-mono font-bold tracking-wider text-[#2CEAA3]">
                    {profile.seal_serial_code}
                  </span>
                </div>

                <div className="flex items-center gap-4 relative z-10">
                  <div className="h-16 w-16 rounded-xl overflow-hidden border-2 border-white/30 bg-black/40 flex items-center justify-center font-black text-white shrink-0">
                    {avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={avatarUrl}
                        alt={profile.display_name}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      profile.display_name.slice(0, 2).toUpperCase()
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="truncate font-display text-lg font-bold text-white">
                      {profile.display_name}
                    </div>
                    <div className="text-xs text-zinc-300 truncate">
                      @{profile.username}{" "}
                      {profile.tiktok_handle && `· ${profile.tiktok_handle}`}
                    </div>
                    <span
                      className={`mt-1 inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${
                        ROLE_META[profile.role].badgeClass
                      }`}
                    >
                      {ROLE_META[profile.role].label}
                    </span>
                  </div>
                </div>

                <div className="flex items-center justify-between text-xs border-t border-white/15 pt-3 relative z-10">
                  <div>
                    <span className="text-zinc-300">Loyalty Points: </span>
                    <strong className="font-mono tabular-nums text-[#2CEAA3]">
                      {profile.loyalty_points.toLocaleString()}
                    </strong>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] text-zinc-300">
                    <RotateCw className="h-3 w-3" /> Tap to Flip
                  </span>
                </div>
              </div>

              {/* Back Face */}
              <div
                data-surface="dark"
                className="trc-passport-foil absolute inset-0 backface-hidden rotate-y-180 rounded-2xl p-6 flex flex-col items-center justify-center text-center border border-[#2CEAA3]/40 text-white shadow-2xl"
              >
                <ShieldCheck className="h-11 w-11 text-[#2CEAA3] mb-2" />
                <div className="text-[11px] font-black uppercase tracking-widest text-[#2CEAA3]">
                  Authenticated Remnant Clan Seal
                </div>
                <div className="mt-1.5 text-lg font-mono font-black tracking-wider text-white">
                  {profile.seal_serial_code}
                </div>
                <p className="mt-2 text-xs text-zinc-300 max-w-xs leading-relaxed">
                  Issued by Mumcy Imisi&apos;s Official Digital Headquarters. Publicly verifiable at{" "}
                  <code className="text-[#2CEAA3]">
                    /verify/{profile.seal_serial_code}
                  </code>
                </p>
              </div>
            </div>
          </div>

          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={async () => {
                const url = `${window.location.origin}/verify/${profile.seal_serial_code}`;
                await navigator.clipboard.writeText(url).catch(() => {});
                setCopiedVerify(true);
                setTimeout(() => setCopiedVerify(false), 2200);
              }}
              className="trc-btn-primary inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
            >
              {copiedVerify ? (
                <>
                  <Check className="h-3.5 w-3.5" />
                  <span>Verification Link Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" />
                  <span>Copy Bio Verification Link</span>
                </>
              )}
            </button>
            <Link
              href={`/verify/${profile.seal_serial_code}`}
              className="trc-btn-quiet gap-1.5 text-xs"
            >
              <span>Public Verify Page</span>
              <ExternalLink className="h-3 w-3 text-[var(--trc-mint)]" />
            </Link>
          </div>
        </div>
      </section>

      {/* Anti-Copy Transferable TRC TikTok Avatar & Handle Seal Studio */}
      <AntiCopySealStudio profile={{ ...profile, avatar_url: avatarUrl || profile.avatar_url }} />

      {/* Shared Photo Crop/Replace/Remove, Education, Profession, Interests & Privacy */}
      <ProfileSocialEditor
        profile={{ ...profile, avatar_url: avatarUrl || null }}
        onProfileUpdated={(updated) => {
          if ("avatar_url" in updated) {
            setAvatarUrl(updated.avatar_url || "");
          }
        }}
      />

      {/* Edit Optional Profile & Business Details */}
      <form
        onSubmit={handleSaveProfile}
        className="trc-sheet space-y-4 rounded-2xl p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="trc-editorial-title flex items-center gap-2 text-base font-bold text-[var(--trc-ink)]">
            <Sparkles className="h-4 w-4 text-[var(--trc-blue)]" /> Edit Profile &amp; Optional Business Info
          </h2>
          <Link
            href={`/profile/${profile.username}`}
            className="trc-btn-quiet text-xs"
          >
            View Public Page →
          </Link>
        </div>

        {savedMsg && (
          <div className="rounded-xl border border-[var(--trc-mint)]/40 bg-[var(--trc-mint-soft)] px-4 py-2.5 text-xs font-semibold text-[var(--trc-mint)]">
            {savedMsg}
          </div>
        )}

        <div className="flex items-center gap-4">
          <label className="trc-btn-quiet cursor-pointer text-xs">
            <Upload className="h-3.5 w-3.5 text-[var(--trc-blue)]" />
            <span>Upload Profile Photo</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleAvatarChange}
              className="hidden"
            />
          </label>
          {avatarUrl && (
            <span className="text-xs font-semibold text-[var(--trc-mint)]">✓ Photo ready</span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[var(--trc-ink-muted)] mb-1">
              Display Name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="trc-field"
            />
          </div>
          <div>
            <label className="block text-[11px] font-semibold text-[var(--trc-ink-muted)] mb-1">
              TikTok @Handle
            </label>
            <input
              type="text"
              value={tiktokHandle}
              onChange={(e) => setTiktokHandle(e.target.value)}
              className="trc-field"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <select
            value={birthDay}
            onChange={(e) => setBirthDay(e.target.value)}
            className="trc-field"
          >
            <option value="">Birth Day</option>
            {Array.from({ length: 31 }, (_, i) => i + 1).map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>

          <select
            value={birthMonth}
            onChange={(e) => setBirthMonth(e.target.value)}
            className="trc-field"
          >
            <option value="">Birth Month</option>
            {MONTH_NAMES.map((m, idx) => (
              <option key={m} value={idx + 1}>
                {m}
              </option>
            ))}
          </select>

          <CountrySelect
            value={normalizeCountryLabel(country) === "Unspecified" ? country : normalizeCountryLabel(country)}
            onChange={(nextCountry) => {
              setCountry(nextCountry);
              setCity("");
            }}
            className="trc-field"
            ariaLabel="Country"
          />

          <CitySelect
            country={country}
            value={city}
            onChange={setCity}
            placeholder="City / State"
            className="trc-field"
            ariaLabel="City or State"
          />
        </div>

        <textarea
          rows={2}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          placeholder="Your Clan bio..."
          className="trc-field"
        />

        {(profile.role === "gifter" ||
          profile.role === "partner" ||
          profile.role === "mumcy_imisi") && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-[var(--trc-border)]">
            <input
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="Business / Brand Name"
              className="trc-field"
            />
            <input
              type="text"
              value={businessDesc}
              onChange={(e) => setBusinessDesc(e.target.value)}
              placeholder="Products / Services Offered"
              className="trc-field"
            />
            <input
              type="url"
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              placeholder="Business Website or WhatsApp Link"
              className="trc-field"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="trc-btn-primary inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs cursor-pointer"
        >
          <Save className="h-3.5 w-3.5" />
          <span>{saving ? "Saving..." : "Save Passport & Profile"}</span>
        </button>
      </form>
    </div>
  );
}
