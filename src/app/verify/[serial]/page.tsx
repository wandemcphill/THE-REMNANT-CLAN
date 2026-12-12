import Link from "next/link";
import { ShieldCheck, ShieldAlert, CheckCircle2, ExternalLink } from "lucide-react";
import { createClient } from "@/lib/supabase/server";
import type { ClanRole } from "@/types/database";
import { ROLE_META } from "@/lib/clan-config";
import { TrcLogo } from "@/components/brand/TrcLogo";
import { PageFrame } from "@/components/layout/PageChrome";

/** Fields returned by trc_verify_clan_seal (and by the fallback select). */
type SealProfile = {
  seal_serial_code: string;
  username: string;
  display_name: string;
  avatar_url: string | null;
  tiktok_handle: string | null;
  role: ClanRole;
  is_subscriber: boolean;
};

export default async function VerifySealPage({
  params,
}: {
  params: Promise<{ serial: string }>;
}) {
  const { serial } = await params;
  const cleanSerial = decodeURIComponent(serial).trim().toUpperCase();
  const supabase = await createClient();

  // Lookup runs in the database (trc_verify_clan_seal) because seal_serial_code is
  // not readable by anonymous visitors. The RPC returns only the fields shown here.
  const { data: matches, error: rpcError } = await supabase.rpc("trc_verify_clan_seal", {
    p_serial: cleanSerial,
  });

  let profile: SealProfile | null = ((matches as SealProfile[] | null) ?? [])[0] ?? null;

  // Fallback for a deploy that runs before migration 20261248 is applied. It reads the serial
  // column directly, which anon can do only until migration 20261249 revokes that column.
  if (rpcError) {
    const { data: direct } = await supabase
      .from("profiles")
      .select("seal_serial_code, username, display_name, avatar_url, tiktok_handle, role, is_subscriber")
      .eq("seal_serial_code", cleanSerial)
      .maybeSingle();
    profile = (direct as SealProfile | null) ?? null;
  }

  return (
    <PageFrame width="auth">
      <div className="trc-card-glow rounded-3xl p-6 sm:p-8 text-center">
        <div className="flex justify-center mb-4">
          <TrcLogo size="md" showWordmark={false} />
        </div>

        {profile ? (
          <>
            <div className="mx-auto mb-3 inline-flex items-center gap-1.5 rounded-full border border-[var(--trc-mint)]/45 bg-emerald-500/15 px-4 py-1 text-xs font-extrabold text-[var(--trc-mint)]">
              <ShieldCheck className="h-4 w-4" /> AUTHENTIC TRC BRAND SEAL
            </div>
            <h1 className="font-display text-2xl font-bold text-[var(--trc-ink)]">
              Verified Member of The Remnant Clan
            </h1>
            <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">
              Serial Code <code className="font-semibold text-[var(--trc-blue)]">{profile.seal_serial_code}</code> belongs exclusively to the account below. Any other TikTok handle using this serial number is an impersonator.
            </p>

            <div className="trc-row mt-6 flex items-center gap-4 p-5 text-left">
              <div className="h-16 w-16 rounded-2xl overflow-hidden border-2 border-[var(--trc-blue)] bg-[var(--trc-surface-elevated)] shrink-0 flex items-center justify-center font-black text-[var(--trc-blue)]">
                {profile.avatar_url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={profile.avatar_url}
                    alt={profile.display_name}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  profile.display_name.slice(0, 2).toUpperCase()
                )}
              </div>
              <div>
                <div className="flex items-center gap-1.5">
                  <span className="text-base font-extrabold text-[var(--trc-ink)]">
                    {profile.display_name}
                  </span>
                  <CheckCircle2 className="h-4 w-4 text-[var(--trc-mint)]" />
                </div>
                <div className="text-xs text-[var(--trc-blue)] font-mono font-bold mt-0.5">
                  Authorized TikTok Handle:{" "}
                  {profile.tiktok_handle || `@${profile.username}`}
                </div>
                <span
                  className={`mt-1.5 inline-block rounded-full border px-2.5 py-0.5 text-[10px] font-bold ${
                    ROLE_META[profile.role].badgeClass
                  }`}
                >
                  {ROLE_META[profile.role].label}
                </span>
              </div>
            </div>

            <div className="mt-6 flex justify-center gap-3">
              {!profile.is_subscriber || profile.role !== "member" ? (
                <Link
                  href={`/profile/${profile.username}`}
                  className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs"
                >
                  <span>Open Official TRC Profile</span>
                  <ExternalLink className="h-3.5 w-3.5" />
                </Link>
              ) : (
                <Link
                  href="/subscribers"
                  className="trc-gold-btn inline-flex items-center gap-1.5 rounded-xl px-5 py-2.5 text-xs"
                >
                  <span>View Official Subscribers Roll</span>
                </Link>
              )}
            </div>
          </>
        ) : (
          <>
            <div className="mx-auto mb-3 inline-flex items-center gap-1.5 rounded-full border border-rose-500/50 bg-rose-500/15 px-4 py-1 text-xs font-extrabold text-rose-400">
              <ShieldAlert className="h-4 w-4" /> UNRECOGNIZED / COUNTERFEIT CODE
            </div>
            <h1 className="font-display text-2xl font-bold text-[var(--trc-ink)]">
              Serial {cleanSerial} Not Found
            </h1>
            <p className="mt-2 text-xs text-[var(--trc-ink-muted)]">
              This code does not match any official Remnant Clan badge. Beware of fake accounts pretending to represent Mumcy Imisi or TRC Leadership.
            </p>
            <Link
              href="/"
              className="mt-6 inline-block trc-gold-btn rounded-xl px-5 py-2.5 text-xs"
            >
              Return to Official TRC HQ
            </Link>
          </>
        )}
      </div>
    </PageFrame>
  );
}
