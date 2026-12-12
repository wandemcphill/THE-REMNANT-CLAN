"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Sparkles, CheckCircle2, BellRing, X, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { MemberAudienceCrm } from "@/types/database";
import { StatusBanner } from "@/components/ui/StatePrimitives";

interface SubtleAudiencePromptProps {
  existingCrm: MemberAudienceCrm | null;
  alwaysExpanded?: boolean;
}

export function SubtleAudiencePrompt({
  existingCrm,
  alwaysExpanded = false,
}: SubtleAudiencePromptProps) {
  const router = useRouter();
  const [hidden, setHidden] = useState(
    !alwaysExpanded && Boolean(existingCrm?.dismissed_prompt)
  );
  const [editing, setEditing] = useState(
    alwaysExpanded || !existingCrm?.reward_claimed
  );

  const [gender, setGender] = useState<string>(existingCrm?.gender || "");
  const [ageRange, setAgeRange] = useState<string>(existingCrm?.age_range || "");
  const [whatsapp, setWhatsapp] = useState<string>(
    existingCrm?.whatsapp_phone || ""
  );
  const [email, setEmail] = useState<string>(existingCrm?.email || "");
  const [optInWhatsapp, setOptInWhatsapp] = useState<boolean>(
    Boolean(existingCrm?.opt_in_whatsapp)
  );
  const [optInEmail, setOptInEmail] = useState<boolean>(
    Boolean(existingCrm?.opt_in_email)
  );
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  if (hidden && !alwaysExpanded) return null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      const supabase = createClient();
      const { data, error } = await supabase.rpc("save_audience_preferences", {
        p_gender: gender || null,
        p_age_range: ageRange || null,
        p_email: email.trim() || null,
        p_whatsapp_phone: whatsapp.trim() || null,
        p_opt_in_email: Boolean(email.trim() && optInEmail),
        p_opt_in_whatsapp: Boolean(whatsapp.trim() && optInWhatsapp),
        p_dismissed: false,
      });

      if (error) {
        setNotice({ tone: "error", message: error.message });
        return;
      }

      setNotice({
        tone: "success",
        message: data?.bonus_awarded
          ? "Preferences saved! +50 Loyalty Points & +1 loyalty ticket credited!"
          : "Alert & profile preferences saved.",
      });
      if (!alwaysExpanded) {
        setEditing(false);
      }
      router.refresh();
    } catch (err) {
      setNotice({
        tone: "error",
        message:
          err instanceof Error
            ? err.message
            : "Could not save preferences right now.",
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDismiss() {
    setHidden(true);
    try {
      const supabase = createClient();
      await supabase.rpc("save_audience_preferences", {
        p_gender: gender || null,
        p_age_range: ageRange || null,
        p_email: email.trim() || null,
        p_whatsapp_phone: whatsapp.trim() || null,
        p_opt_in_email: optInEmail,
        p_opt_in_whatsapp: optInWhatsapp,
        p_dismissed: true,
      });
    } catch {
      // Keep dismissed locally
    }
  }

  if (!editing && !alwaysExpanded) {
    return (
      <div className="trc-card rounded-2xl p-4 space-y-2.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-[var(--trc-ink)]">
            <CheckCircle2 className="h-4 w-4 text-[var(--trc-mint)] shrink-0" />
            <span>
              Profile card saved. Manage channel consent here or on the notifications page.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="text-[var(--trc-blue)] font-bold hover:underline cursor-pointer"
          >
            Edit preferences →
          </button>
        </div>
        {notice ? (
          <StatusBanner tone={notice.tone} message={notice.message} />
        ) : null}
      </div>
    );
  }

  return (
    <section className="trc-card rounded-3xl p-5 sm:p-6 relative">
      {!alwaysExpanded && (
        <button
          type="button"
          onClick={handleDismiss}
          title="Maybe later"
          aria-label="Dismiss profile card prompt"
          className="absolute right-4 top-4 rounded-full p-1.5 text-[var(--trc-ink-muted)] hover:bg-[var(--trc-surface-2)] hover:text-[var(--trc-ink)] cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      )}

      <div className="flex flex-wrap items-center gap-2 mb-1">
        <span className="trc-eyebrow inline-flex items-center gap-1.5">
          <BellRing className="h-3 w-3" /> VIP Direct LIVE Link &amp; Bonus Perks
        </span>
        {!existingCrm?.reward_claimed && (
          <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-[var(--trc-mint)]">
            <Sparkles className="h-3.5 w-3.5" /> +50 Points &amp; +1 loyalty ticket
          </span>
        )}
      </div>

      <h3 className="text-base sm:text-lg font-black text-[var(--trc-ink)]">
        {alwaysExpanded ? "WhatsApp & Email Show Alert Preferences" : "Complete your profile card"}
      </h3>
      <p className="mt-0.5 text-xs text-[var(--trc-ink-muted)] max-w-2xl">
        Save your contact details and explicitly choose whether to receive LIVE show alerts. You can also manage granular category toggles on the{" "}
        <Link href="/notifications" className="text-[var(--trc-blue)] font-semibold underline">
          notifications page
        </Link>
        .
      </p>

      <form onSubmit={handleSave} className="mt-4 space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-[var(--trc-ink-soft)] mb-1">
              Gender
            </label>
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value)}
              className="trc-field"
            >
              <option value="">Select...</option>
              <option value="female">Female</option>
              <option value="male">Male</option>
              <option value="prefer_not_to_say">Prefer not to say</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[var(--trc-ink-soft)] mb-1">
              Age Range
            </label>
            <select
              value={ageRange}
              onChange={(e) => setAgeRange(e.target.value)}
              className="trc-field"
            >
              <option value="">Select range...</option>
              <option value="18-24">18 – 24</option>
              <option value="25-34">25 – 34</option>
              <option value="35-44">35 – 44</option>
              <option value="45-54">45 – 54</option>
              <option value="55+">55+</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[var(--trc-ink-soft)] mb-1">
              WhatsApp Number (Preferred)
            </label>
            <input
              type="tel"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="+234 80..."
              className="trc-field"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-[var(--trc-ink-soft)] mb-1">
              Email Address
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="trc-field"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 rounded-xl border border-[var(--trc-border)] bg-[var(--trc-surface-2)]/60 px-3.5 py-2.5 text-xs">
          <label className="inline-flex items-center gap-2 font-semibold text-[var(--trc-ink)] cursor-pointer">
            <input
              type="checkbox"
              checked={optInWhatsapp}
              onChange={(e) => setOptInWhatsapp(e.target.checked)}
              className="accent-[var(--trc-blue)]"
            />
            <span>Opt in to WhatsApp LIVE alerts</span>
          </label>
          <label className="inline-flex items-center gap-2 font-semibold text-[var(--trc-ink)] cursor-pointer">
            <input
              type="checkbox"
              checked={optInEmail}
              onChange={(e) => setOptInEmail(e.target.checked)}
              className="accent-[var(--trc-blue)]"
            />
            <span>Opt in to Email LIVE alerts</span>
          </label>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <p className="text-[11px] text-[var(--trc-ink-muted)] max-w-xl">
            Opt-in is strictly optional and you can turn off any channel anytime.
          </p>
          <button
            type="submit"
            disabled={saving}
            className="trc-gold-btn rounded-xl px-5 py-2.5 text-xs cursor-pointer disabled:opacity-60"
          >
            {saving
              ? "Saving..."
              : existingCrm?.reward_claimed
                ? "Save preferences"
                : "Save preferences (+50 Pts & 1 Ticket)"}
          </button>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-[var(--trc-ink-muted)]">
          <ShieldCheck className="h-3.5 w-3.5 text-[var(--trc-mint)] shrink-0" />
          <span>
            Kept strictly private inside TRC HQ — never shown publicly on your profile.
          </span>
        </div>

        {notice ? (
          <StatusBanner tone={notice.tone} message={notice.message} />
        ) : null}
      </form>
    </section>
  );
}
