"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Flame } from "lucide-react";
import { createClient } from "@/lib/supabase/client";

export function CheckinButton({ alreadyClaimedToday }: { alreadyClaimedToday: boolean }) {
  const router = useRouter();
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function claim() {
    setBusy(true);
    const supabase = createClient();
    const { data, error } = await supabase.rpc("claim_daily_checkin");
    setBusy(false);
    if (error) {
      setMsg(error.message);
      return;
    }
    setMsg(
      data?.already_claimed
        ? `Already claimed today · 🔥 ${data.streak}-day streak`
        : `+20 points claimed · 🔥 ${data?.streak}-day streak`
    );
    router.refresh();
  }

  return (
    <div>
      <button
        type="button"
        onClick={claim}
        disabled={busy}
        className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-4 py-2.5 text-xs cursor-pointer disabled:opacity-60"
      >
        <Flame className="h-4 w-4" />
        <span>{alreadyClaimedToday ? "Checked in today ✓" : "Claim Daily Check-In (+20)"}</span>
      </button>
      {msg && <p className="mt-1.5 text-[11px] font-semibold text-emerald-300">{msg}</p>}
    </div>
  );
}
