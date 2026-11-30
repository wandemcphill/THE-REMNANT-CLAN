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
import type { Profile } from "@/types/database";
import { MONTH_NAMES, ROLE_META } from "@/lib/clan-config";
import { AntiCopySealStudio } from "@/components/brand/AntiCopySealStudio";
import { TrcLogo } from "@/components/brand/TrcLogo";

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
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [copiedVerify, setCopiedVerify] = useState(false);

  async function handleAvatarChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSaving(true);
    try {
      const uploaded = await uploadClanMedia(file, "avatar");
      setAvatarUrl(uploaded.url);
    } finally {
      setSaving(false);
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
    if (!error) {
      setSavedMsg("Clan Passport & Profile updated!");
      router.refresh();
    }
  }

  return (
    <div className="space-y-8">
      {/* Header + 3D Interactive Clan Passport */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-6 space-y-3">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.2em] text-amber-300">
            <IdCard className="h-3.5 w-3.5" /> Official Digital Identity
          </div>
          <h1 className="text-2xl sm:text-3xl font-black text-white">
            The Remnant Clan Passport
          </h1>
          <p className="text-xs sm:text-sm text-zinc-300 leading-relaxed">
            Your cryptographic Clan identity card, loyalty rank, collectible badges, and anti-copy TRC seal credentials. Tap your passport card to flip and inspect your verification seal!
          </p>

          <div className="flex flex-wrap gap-2 pt-2">
            {(profile.badges || []).map((badge, idx) => (
              <span
                key={idx}
                className="inline-flex items-center gap-1 rounded-full bg-amber-400/15 border border-amber-400/35 px-3 py-1 text-xs font-bold text-amber-200"
              >
                <Award className="h-3.5 w-3.5 text-amber-300" /> {badge}
              </span>
            ))}
          </div>
        </div>

        {/* 3D Flip Passport Card */}
        <div className="lg:col-span-6 flex flex-col items-center">
          <div
            onClick={() => setFlipped(!flipped)}
            className="w-full max-w-md h-64 perspective-1000 cursor-pointer"
          >
            <div
              className={`relative w-full h-full transition-transform duration-700 preserve-3d ${
                flipped ? "rotate-y-180" : ""
              }`}
            >
              {/* Front Face */}
              <div className="absolute inset-0 backface-hidden trc-card-glow rounded-3xl p-6 flex flex-col justify-between border-2 border-amber-400/50">
                <div className="flex items-center justify-between">
                  <TrcLogo size="sm" subtitle="CLAN PASSPORT" />
                  <span className="rounded-full bg-black/60 border border-amber-400/40 px-3 py-1 text-[10px] font-mono font-bold text-amber-300">
                    {profile.seal_serial_code}
                  </span>
                </div>

                <div className="flex items-center gap-4">
                  <div className="h-16 w-16 rounded-2xl overflow-hidden border-2 border-amber-400 bg-zinc-900 flex items-center justify-center font-black text-amber-300 shrink-0">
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
                    <div className="text-lg font-black text-white truncate">
                      {profile.display_name}
                    </div>
                    <div className="text-xs text-zinc-400 truncate">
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

                <div className="flex items-center justify-between text-xs border-t border-white/10 pt-3">
                  <div>
                    <span className="text-zinc-400">Loyalty Points: </span>
                    <strong className="text-amber-300">
                      {profile.loyalty_points.toLocaleString()}
                    </strong>
                  </div>
                  <span className="inline-flex items-center gap-1 text-[11px] text-zinc-400">
                    <RotateCw className="h-3 w-3" /> Tap to Flip
                  </span>
                </div>
              </div>

              {/* Back Face */}
              <div className="absolute inset-0 backface-hidden rotate-y-180 trc-card-glow rounded-3xl p-6 flex flex-col items-center justify-center text-center border-2 border-emerald-400/50">
                <ShieldCheck className="h-12 w-12 text-emerald-400 mb-2" />
                <div className="text-xs font-extrabold uppercase tracking-widest text-amber-300">
                  Authenticated Remnant Clan Seal
                </div>
                <div className="mt-1 text-lg font-mono font-black text-white">
                  {profile.seal_serial_code}
                </div>
                <p className="mt-2 text-xs text-zinc-400 max-w-xs">
                  Issued by Mumcy Imisi&apos;s Official Digital Headquarters. Publicly verifiable at{" "}
                  <code className="text-emerald-300">
                    /verify/{profile.seal_serial_code}
                  </code>
                </p>
              </div>
            </div>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={async () => {
                const url = `${window.location.origin}/verify/${profile.seal_serial_code}`;
                await navigator.clipboard.writeText(url).catch(() => {});
                setCopiedVerify(true);
                setTimeout(() => setCopiedVerify(false), 2200);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/40 bg-amber-400/10 px-3.5 py-2 text-xs font-extrabold text-amber-200 hover:bg-amber-400/20 cursor-pointer"
            >
              {copiedVerify ? (
                <>
                  <Check className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Verification Link Copied!</span>
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5 text-amber-300" />
                  <span>Copy Bio Verification Link</span>
                </>
              )}
            </button>
            <Link
              href={`/verify/${profile.seal_serial_code}`}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-zinc-200 hover:border-emerald-400/40"
            >
              <span>Public Verify Page</span>
              <ExternalLink className="h-3 w-3 text-emerald-300" />
            </Link>
          </div>
        </div>
      </section>

      {/* Anti-Copy Transferable TRC TikTok Avatar & Handle Seal Studio */}
      <AntiCopySealStudio profile={{ ...profile, avatar_url: avatarUrl || profile.avatar_url }} />

      {/* Edit Optional Profile & Business Details */}
      <form
        onSubmit={handleSaveProfile}
        className="trc-card rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-extrabold text-white flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-300" /> Edit Profile &amp; Optional Business Info
          </h2>
          <Link
            href={`/profile/${profile.username}`}
            className="text-xs font-bold text-amber-300 hover:underline"
          >
            View Public Page →
          </Link>
        </div>

        {savedMsg && (
          <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200">
            {savedMsg}
          </div>
        )}

        <div className="flex items-center gap-4">
          <label className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-zinc-200 hover:bg-white/10 cursor-pointer">
            <Upload className="h-3.5 w-3.5 text-amber-300" />
            <span>Upload Profile Photo</span>
            <input
              type="file"
              accept="image/*"
              onChange={handleAvatarChange}
              className="hidden"
            />
          </label>
          {avatarUrl && (
            <span className="text-xs text-emerald-300">✓ Photo ready</span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">
              Display Name
            </label>
            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white"
            />
          </div>
          <div>
            <label className="block text-[11px] text-zinc-400 mb-1">
              TikTok @Handle
            </label>
            <input
              type="text"
              value={tiktokHandle}
              onChange={(e) => setTiktokHandle(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-black/50 px-3.5 py-2 text-xs text-white"
            />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <select
            value={birthDay}
            onChange={(e) => setBirthDay(e.target.value)}
            className="rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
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
            className="rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
          >
            <option value="">Birth Month</option>
            {MONTH_NAMES.map((m, idx) => (
              <option key={m} value={idx + 1}>
                {m}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={city}
            onChange={(e) => setCity(e.target.value)}
            placeholder="City / State"
            className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
          />

          <input
            type="text"
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            placeholder="Country"
            className="rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
          />
        </div>

        <textarea
          rows={2}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          placeholder="Your Clan bio..."
          className="w-full rounded-xl border border-white/15 bg-black/50 p-3 text-xs text-white"
        />

        {(profile.role === "gifter" ||
          profile.role === "partner" ||
          profile.role === "mumcy_imisi") && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-white/10">
            <input
              type="text"
              value={businessName}
              onChange={(e) => setBusinessName(e.target.value)}
              placeholder="Business / Brand Name"
              className="rounded-xl border border-amber-400/25 bg-black/50 px-3 py-2 text-xs text-white"
            />
            <input
              type="text"
              value={businessDesc}
              onChange={(e) => setBusinessDesc(e.target.value)}
              placeholder="Products / Services Offered"
              className="rounded-xl border border-amber-400/25 bg-black/50 px-3 py-2 text-xs text-white"
            />
            <input
              type="url"
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              placeholder="Business Website or WhatsApp Link"
              className="rounded-xl border border-amber-400/25 bg-black/50 px-3 py-2 text-xs text-white"
            />
          </div>
        )}

        <button
          type="submit"
          disabled={saving}
          className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs cursor-pointer"
        >
          <Save className="h-3.5 w-3.5" />
          <span>{saving ? "Saving..." : "Save Passport & Profile"}</span>
        </button>
      </form>
    </div>
  );
}
