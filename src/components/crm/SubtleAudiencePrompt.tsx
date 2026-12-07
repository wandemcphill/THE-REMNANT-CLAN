"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, CheckCircle2, BellRing, X, ShieldCheck } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import type { MemberAudienceCrm } from "@/types/database";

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
  const [optWhatsapp, setOptWhatsapp] = useState<boolean>(
    existingCrm?.opt_in_whatsapp ?? false
  );
  const [optEmail, setOptEmail] = useState<boolean>(
    existingCrm?.opt_in_email ?? false
  );
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  if (hidden && !alwaysExpanded) return null;

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("save_audience_preferences", {
      p_gender: gender || null,
      p_age_range: ageRange || null,
      p_email: email.trim() || null,
      p_whatsapp_phone: whatsapp.trim() || null,
      p_opt_in_email: optEmail,
      p_opt_in_whatsapp: optWhatsapp,
      p_dismissed: false,
    });
    setSaving(false);

    if (error) {
      setMsg(`Error: ${error.message}`);
      return;
    }

    setMsg(
      data?.bonus_awarded
        ? "✓ Preferences saved! +50 Loyalty Points & +1 Raffle Ticket credited!"
        : "✓ Your WhatsApp & Email LIVE alert preferences have been updated."
    );
    if (!alwaysExpanded) {
      setEditing(false);
    }
    router.refresh();
  }

  async function handleDismiss() {
    setHidden(true);
    const supabase = createClient();
    await supabase.rpc("save_audience_preferences", {
      p_gender: gender || null,
      p_age_range: ageRange || null,
      p_email: email.trim() || null,
      p_whatsapp_phone: whatsapp.trim() || null,
      p_opt_in_email: optEmail,
      p_opt_in_whatsapp: optWhatsapp,
      p_dismissed: true,
    });
  }

  async function handleQuickOptOutAll() {
    setOptEmail(false);
    setOptWhatsapp(false);
    const supabase = createClient();
    await supabase.rpc("save_audience_preferences", {
      p_gender: gender || null,
      p_age_range: ageRange || null,
      p_email: email.trim() || null,
      p_whatsapp_phone: whatsapp.trim() || null,
      p_opt_in_email: false,
      p_opt_in_whatsapp: false,
      p_dismissed: false,
    });
    setMsg("✓ You have opted out of WhatsApp and Email broadcasts. You can re-enable anytime.");
    router.refresh();
  }

  if (!editing && !alwaysExpanded) {
    return (
      <div className="trc-card rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2 text-zinc-200">
          <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          <span>
            Direct LIVE Link Alerts:{" "}
            <strong className="text-white">
              WhatsApp {optWhatsapp ? "On" : "Off"} · Email {optEmail ? "On" : "Off"}
            </strong>
          </span>
        </div>
        <button
          type="button"
          onClick={() => setEditing(true)}
          className="text-amber-300 font-bold hover:underline cursor-pointer"
        >
          Manage / Opt Out →
        </button>
      </div>
    );
  }

  return (
    <section className="trc-card-glow rounded-3xl p-5 sm:p-6 relative">
      {!alwaysExpanded && (
        <button
          type="button"
          onClick={handleDismiss}
          title="Maybe later"
          className="absolute right-4 top-4 rounded-full p-1.5 text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
        >
          <X className="h-4 w-4" />
        </button>
      )}

      <div className="flex flex-wrap items-center gap-2 mb-1">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-3 py-0.5 text-[10px] font-black uppercase tracking-wider text-amber-200">
          <BellRing className="h-3 w-3" /> VIP Direct LIVE Link &amp; Bonus Perks
        </span>
        {!existingCrm?.reward_claimed && (
          <span className="inline-flex items-center gap-1 text-[11px] font-extrabold text-emerald-300">
            <Sparkles className="h-3.5 w-3.5" /> +50 Points &amp; +1 Free Raffle Ticket
          </span>
        )}
      </div>

      <h3 className="text-base sm:text-lg font-black text-white">
        Get Mumcy Imisi&apos;s Direct LIVE Stream Link on WhatsApp or Email
      </h3>
      <p className="mt-0.5 text-xs text-zinc-300 max-w-2xl">
        Want a 1-tap link sent straight to your WhatsApp or inbox the moment{" "}
        <strong>@mumcyimisiioluwa</strong> goes LIVE for Box Battles &amp; Giveaways? Complete this quick 15-second card — opt out anytime in 1 click.
      </p>

      <form onSubmit={handleSave} className="mt-4 space-y-3.5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
              Gender
            </label>
            <select
              value={gender}
              onChange={(e) => setGender(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
            >
              <option value="">Select...</option>
              <option value="female">Female</option>
              <option value="male">Male</option>
              <option value="prefer_not_to_say">Prefer not to say</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
              Age Range
            </label>
            <select
              value={ageRange}
              onChange={(e) => setAgeRange(e.target.value)}
              className="w-full rounded-xl border border-white/15 bg-zinc-950 px-3 py-2 text-xs text-white"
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
            <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
              WhatsApp Number (Preferred)
            </label>
            <input
              type="tel"
              value={whatsapp}
              onChange={(e) => setWhatsapp(e.target.value)}
              placeholder="+234 80..."
              className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
            />
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-zinc-300 mb-1">
              Email Address
            </label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full rounded-xl border border-white/15 bg-black/50 px-3 py-2 text-xs text-white"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-4 text-xs text-zinc-200">
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={optWhatsapp}
                onChange={(e) => setOptWhatsapp(e.target.checked)}
                className="accent-emerald-400"
              />
              <span>Send LIVE URL via WhatsApp</span>
            </label>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={optEmail}
                onChange={(e) => setOptEmail(e.target.checked)}
                className="accent-amber-400"
              />
              <span>Send LIVE URL via Email</span>
            </label>
          </div>
          <p className="text-[11px] text-zinc-500">
            Marketing messages are optional. Leaving both off still saves your profile
            and can earn the profile reward. WhatsApp and SMS are not sent until the
            number is verified.
          </p>

          <div className="flex items-center gap-2.5">
            {existingCrm && (
              <button
                type="button"
                onClick={handleQuickOptOutAll}
                className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-zinc-300 hover:text-rose-300 cursor-pointer"
              >
                Opt Out All
              </button>
            )}
            <button
              type="submit"
              disabled={saving}
              className="trc-gold-btn rounded-xl px-5 py-2.5 text-xs cursor-pointer disabled:opacity-60"
            >
              {saving
                ? "Saving..."
                : existingCrm?.reward_claimed
                ? "Save Alert Preferences"
                : "Activate Alerts (+50 Pts & 1 Ticket)"}
            </button>
          </div>
        </div>

        <div className="flex items-center gap-1.5 text-[11px] text-zinc-400">
          <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
          <span>
            Kept strictly private inside TRC HQ — never shown publicly on your profile.
          </span>
        </div>

        {msg && (
          <p className="text-xs font-bold text-emerald-300">{msg}</p>
        )}
      </form>
    </section>
  );
}
