import { PageFrame } from "@/components/layout/PageChrome";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AdminCommandClient } from "@/components/admin/AdminCommandClient";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import type { AdCampaign, ClanSettings, Profile } from "@/types/database";
import { isClanAdmin } from "@/lib/clan-config";

export default async function AdminPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/auth?next=/admin&mode=login");

  const { data: me } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  const currentUser = me as Profile | null;
  if (!currentUser || !isClanAdmin(currentUser.role)) {
    redirect("/");
  }

  const [
    { data: settings },
    { data: members },
    { data: inquiries },
    { data: verifications },
    { data: campaigns },
    m1,
    m2,
    m3,
    m4,
    m5,
    m6,
  ] = await Promise.all([
    supabase.from("clan_settings").select("*").eq("id", "trc").maybeSingle(),
    supabase
      .from("profiles")
      .select("*")
      .order("created_at", { ascending: true }),
    supabase
      .from("ad_inquiries")
      .select("*")
      .order("created_at", { ascending: false }),
    supabase
      .from("verification_requests")
      .select("*, user:profiles!verification_requests_user_id_fkey(username, display_name)")
      .eq("status", "pending")
      .order("created_at", { ascending: false }),
    supabase
      .from("ad_campaigns")
      .select("*")
      .order("is_active", { ascending: false })
      .order("impressions_count", { ascending: false }),
      supabase.from("coin_cashout_requests").select("id", { count: "exact", head: true }).in("status", ["pending_transfer", "verifying", "processing_payout"]),
      supabase.from("help_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
      supabase.from("box_applications").select("id", { count: "exact", head: true }).eq("status", "pending"),
      supabase.from("coin_listings").select("id", { count: "exact", head: true }).eq("status", "active"),
      supabase.from("giveaways").select("id", { count: "exact", head: true }).eq("status", "active"),
      supabase.from("posts").select("id", { count: "exact", head: true }),
    ]);

  const metrics = [
    { label: "Registered Accounts", value: (members || []).length, href: null as string | null },
    { label: "Open Cash-Outs", value: m1.count ?? 0, href: "/admin/cashouts" },
    { label: "Help Requests Pending", value: m2.count ?? 0, href: "/help" },
    { label: "Box Applicants Pending", value: m3.count ?? 0, href: "/battles" },
    { label: "Active Coin Listings", value: m4.count ?? 0, href: "/coins" },
    { label: "Active Giveaways", value: m5.count ?? 0, href: "/giveaways" },
    { label: "Feed Posts", value: m6.count ?? 0, href: "/" },
    { label: "Ad Proposals", value: (inquiries || []).length, href: "/advertise" },
  ];

  return (
    
    <PageFrame>
    <div className="space-y-6">
      <AdminSubNav />
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {metrics.map((m) => {
          const body = (
            <div className="trc-card rounded-2xl p-4 h-full hover:border-amber-400/45 transition">
              <div className="text-2xl font-black text-white tabular-nums">{m.value}</div>
              <div className="text-[11px] text-zinc-400">{m.label}</div>
            </div>
          );
          return m.href ? (
            <Link key={m.label} href={m.href}>
              {body}
            </Link>
          ) : (
            <div key={m.label}>{body}</div>
          );
        })}
      </section>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
        <Link
          href="/admin/cashouts"
          className="trc-card-glow rounded-2xl p-4 flex items-center justify-between hover:border-amber-400/60 transition"
        >
          <span className="text-sm font-extrabold text-white">
            Coin-to-Cash Operations Desk
          </span>
          <span className="text-xs font-bold text-amber-300 shrink-0 ml-2">
            {m1.count ?? 0} open →
          </span>
        </Link>
        <Link
          href="/admin/audience"
          className="trc-card-glow rounded-2xl p-4 flex items-center justify-between hover:border-amber-400/60 transition"
        >
          <span className="text-sm font-extrabold text-white">
            Audience Demographics &amp; LIVE Email/WhatsApp Blast
          </span>
          <span className="text-xs font-bold text-emerald-300 shrink-0 ml-2">
            CRM &amp; CSV →
          </span>
        </Link>
        <Link
          href="/clinic"
          className="trc-card-glow rounded-2xl p-4 flex items-center justify-between hover:border-amber-400/60 transition"
        >
          <span className="text-sm font-extrabold text-white">
            TikTok Coach Clinic &amp; Push Bell Desk
          </span>
          <span className="text-xs font-bold text-amber-300 shrink-0 ml-2">
            Open Desk →
          </span>
        </Link>
      </div>
    <AdminCommandClient
      currentUser={currentUser}
      settings={
        (settings as ClanSettings | null) ?? {
          id: "trc",
          clan_name: "The Remnant Clan",
          short_code: "TRC",
          founder_name: "Mumcy Imisi",
          founder_tiktok_handle: "@mumcyimisiioluwa",
          founder_tiktok_url: "https://www.tiktok.com/@mumcyimisiioluwa",
          is_live_now: true,
          live_title: "Mumcy Imisi LIVE",
          live_stream_url: "https://www.tiktok.com/@mumcyimisiioluwa/live",
          baseline_community_reach: 64200,
          updated_at: new Date().toISOString(),
        }
      }
      members={(members || []) as Profile[]}
      inquiries={inquiries || []}
      pendingVerifications={verifications || []}
      campaigns={(campaigns || []) as AdCampaign[]}
    />
    </div>
    </PageFrame>
  );
}
