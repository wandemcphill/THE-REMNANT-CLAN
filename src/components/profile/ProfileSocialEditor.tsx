"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  Check,
  Loader2,
  Lock,
  Save,
  Trash2,
} from "lucide-react";
import type { Profile, ProfilePrivacySettings } from "@/types/database";
import { uploadClanMedia } from "@/lib/upload-media";
import { normalizePrivacySettings } from "@/lib/public-profile";
import { AvatarCropModal } from "@/components/profile/AvatarCropModal";
import { StatusBanner } from "@/components/ui/StatePrimitives";
import { AGE_RANGE_OPTIONS, EDUCATION_LEVEL_OPTIONS } from "@/lib/geography";

export interface ProfileSocialEditorProps {
  profile: Profile;
  onProfileUpdated?: (updated: Partial<Profile>) => void;
}

const PRIVACY_LABELS: Array<{
  key: keyof ProfilePrivacySettings;
  label: string;
  hint: string;
}> = [
  {
    key: "show_birthday",
    label: "Share birthday in clan list",
    hint: "Only your day and month are shown to signed-in members when enabled.",
  },
  {
    key: "show_age",
    label: "Show optional age",
    hint: "Only signed-in members can see your optional age or range.",
  },
  {
    key: "show_education",
    label: "Show education qualification",
    hint: "Visible on your public profile and game overlays.",
  },
  {
    key: "show_profession",
    label: "Show profession / occupation",
    hint: "Visible on your public profile and game overlays.",
  },
  {
    key: "show_activity",
    label: "Share public activity",
    hint: "Show your wins, milestones, and public game results to followers.",
  },
  {
    key: "show_gifts",
    label: "Show public gifts",
    hint: "Allow public appreciation gifts you receive to appear in activity.",
  },
  {
    key: "discoverable",
    label: "Discoverable in player search",
    hint: "Allow other players to discover you by game ranks and interests.",
  },
  {
    key: "allow_dm_requests",
    label: "Allow member message requests",
    hint: "Turn off to block new incoming member message requests.",
  },
  {
    key: "mute_reactions",
    label: "Mute sticker reactions in games",
    hint: "Hide live sticker reaction bursts during multiplayer matches.",
  },
];

/**
 * Shared profile photo (upload, crop, replace, remove), personal info
 * (age_display, education, profession, interests), and privacy controls.
 */
export function ProfileSocialEditor({
  profile,
  onProfileUpdated,
}: ProfileSocialEditorProps) {
  const router = useRouter();
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile.avatar_url);
  const [pendingCropFile, setPendingCropFile] = useState<File | null>(null);
  const [ageDisplay, setAgeDisplay] = useState(profile.age_display ?? "");
  const [educationLevel, setEducationLevel] = useState(
    profile.education_level ?? "",
  );
  const [profession, setProfession] = useState(profile.profession ?? "");
  const [interestsRaw, setInterestsRaw] = useState(
    Array.isArray(profile.interests) ? profile.interests.join(", ") : "",
  );
  const [privacy, setPrivacy] = useState<ProfilePrivacySettings>(() =>
    normalizePrivacySettings(profile.privacy_settings),
  );
  const [hideFromLeaderboards,setHideFromLeaderboards] = useState(
    Boolean((profile as Profile & { hide_from_leaderboards?: boolean }).hide_from_leaderboards),
  );
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  async function handleConfirmCrop(croppedFile: File) {
    setBusy(true);
    setStatus(null);
    try {
      const uploaded = await uploadClanMedia(croppedFile, "avatar");
      const res = await fetch("/api/profile/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ avatar_url: uploaded.url }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Failed to save uploaded photo");
      }
      setAvatarUrl(uploaded.url);
      setPendingCropFile(null);
      onProfileUpdated?.({ avatar_url: uploaded.url });
      setStatus({ tone: "success", message: "Profile photo cropped and saved." });
      router.refresh();
    } catch (err) {
      setStatus({
        tone: "error",
        message: err instanceof Error ? err.message : "Could not upload photo",
      });
      setPendingCropFile(null);
    } finally {
      setBusy(false);
    }
  }

  async function handleRemovePhoto() {
    setBusy(true);
    setStatus(null);
    try {
      const res = await fetch("/api/profile/me", { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Could not remove photo");
      }
      setAvatarUrl(null);
      onProfileUpdated?.({ avatar_url: null });
      setStatus({ tone: "success", message: "Profile photo removed." });
      router.refresh();
    } catch (err) {
      setStatus({
        tone: "error",
        message: err instanceof Error ? err.message : "Could not remove photo",
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveSocial(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatus(null);
    try {
      const interests = interestsRaw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
        .slice(0, 12);

      const res = await fetch("/api/profile/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          age_display: ageDisplay.trim() || null,
          education_level: educationLevel.trim() || null,
          profession: profession.trim() || null,
          interests,
          privacy_settings: privacy,
          hide_from_leaderboards: hideFromLeaderboards,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(json.error || "Could not save social profile settings");
      }
      onProfileUpdated?.({
        age_display: ageDisplay.trim() || null,
        education_level: educationLevel.trim() || null,
        profession: profession.trim() || null,
        interests,
        privacy_settings: privacy,
        hide_from_leaderboards: hideFromLeaderboards,
      } as Partial<Profile>);
      setStatus({
        tone: "success",
        message: "Social identity & privacy settings saved.",
      });
      router.refresh();
    } catch (err) {
      setStatus({
        tone: "error",
        message: err instanceof Error ? err.message : "Save failed",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="trc-card rounded-3xl p-5 sm:p-6 space-y-5">
      <AvatarCropModal
        file={pendingCropFile}
        onCancel={() => setPendingCropFile(null)}
        onConfirm={handleConfirmCrop}
      />

      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--trc-border)] pb-4">
        <div className="flex items-center gap-3.5">
          <div className="h-16 w-16 shrink-0 overflow-hidden rounded-2xl border-2 border-amber-400/60 bg-zinc-900 flex items-center justify-center text-lg font-black text-amber-300">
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
          <div>
            <h3 className="font-display text-base font-bold">
              Shared Game &amp; Social Photo
            </h3>
            <p className="text-xs opacity-75">
              Same photo appears across Chase, Quiz Arena, Box Games, and DMs.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="trc-btn-primary inline-flex items-center gap-1.5 px-3.5 py-2 text-xs cursor-pointer">
            <Camera className="h-3.5 w-3.5" />
            <span>{avatarUrl ? "Replace & Crop Photo" : "Upload & Crop Photo"}</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
              className="hidden"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) setPendingCropFile(file);
              }}
            />
          </label>
          {avatarUrl ? (
            <button
              type="button"
              onClick={handleRemovePhoto}
              disabled={busy}
              className="trc-btn-quiet inline-flex items-center gap-1.5 px-3 py-2 text-xs text-rose-300 cursor-pointer disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Remove</span>
            </button>
          ) : null}
        </div>
      </div>

      {status ? <StatusBanner tone={status.tone} message={status.message} /> : null}

      <form onSubmit={handleSaveSocial} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-[11px] font-semibold opacity-75 mb-1">
              Optional Age Range
            </label>
            <select
              value={ageDisplay}
              onChange={(e) => setAgeDisplay(e.target.value)}
              className="trc-field"
            >
              <option value="">Prefer not to share</option>
              {ageDisplay && !AGE_RANGE_OPTIONS.includes(ageDisplay) ? (
                <option value={ageDisplay}>{ageDisplay}</option>
              ) : null}
              {AGE_RANGE_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold opacity-75 mb-1">
              Highest Educational Qualification
            </label>
            <select
              value={educationLevel}
              onChange={(e) => setEducationLevel(e.target.value)}
              className="trc-field"
            >
              <option value="">Select qualification...</option>
              {educationLevel && !EDUCATION_LEVEL_OPTIONS.includes(educationLevel) ? (
                <option value={educationLevel}>{educationLevel}</option>
              ) : null}
              {EDUCATION_LEVEL_OPTIONS.map((opt) => (
                <option key={opt} value={opt}>
                  {opt}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[11px] font-semibold opacity-75 mb-1">
              Profession / Occupation
            </label>
            <input
              type="text"
              maxLength={80}
              value={profession}
              onChange={(e) => setProfession(e.target.value)}
              placeholder="e.g. Product Designer"
              className="trc-field"
            />
          </div>
        </div>

        <div>
          <label className="block text-[11px] font-semibold opacity-75 mb-1">
            Optional Interests (comma-separated, up to 12)
          </label>
          <input
            type="text"
            value={interestsRaw}
            onChange={(e) => setInterestsRaw(e.target.value)}
            placeholder="e.g. Chase, Football, Naija Trivia, Afrobeats"
            className="trc-field"
          />
        </div>

        <div className="space-y-2 pt-2 border-t border-[var(--trc-border)]">
          <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider opacity-75">
            <Lock className="h-3.5 w-3.5" />
            <span>Privacy &amp; Social Controls</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {PRIVACY_LABELS.map((item) => (
              <label
                key={item.key}
                className="flex items-start gap-2.5 rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface-2)]/50 p-3 text-xs cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={privacy[item.key]}
                  onChange={(e) =>
                    setPrivacy((prev) => ({ ...prev, [item.key]: e.target.checked }))
                  }
                  className="mt-0.5 h-4 w-4 rounded accent-[var(--trc-blue)]"
                />
                <span>
                  <span className="block font-semibold">{item.label}</span>
                  <span className="block text-[11px] opacity-70">{item.hint}</span>
                </span>
              </label>
            ))}
          </div>
          <label className="mt-3 flex cursor-pointer items-start gap-2.5 rounded-2xl border border-[var(--trc-border)] bg-[var(--trc-surface-2)]/50 p-3 text-xs">
            <input type="checkbox" checked={hideFromLeaderboards} onChange={(e)=>setHideFromLeaderboards(e.target.checked)} className="mt-0.5 h-4 w-4 rounded accent-[var(--trc-blue)]"/>
            <span><span className="block font-semibold">Hide me from all public leaderboards</span><span className="block text-[11px] opacity-70">Your profile will not appear in competitive or gifter rankings, even when your score or gifts would place you at the top. You can turn this back on any time.</span></span>
          </label>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={busy}
            className="trc-btn-primary inline-flex items-center gap-1.5 px-5 py-2.5 text-xs cursor-pointer disabled:opacity-60"
          >
            {busy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : status?.tone === "success" ? (
              <Check className="h-3.5 w-3.5" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            <span>{busy ? "Saving..." : "Save Social & Privacy Info"}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
