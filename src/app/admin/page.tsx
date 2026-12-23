import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AdminCommandClient } from "@/components/admin/AdminCommandClient";
import { AdminSubNav } from "@/components/admin/AdminSubNav";
import { AccessDeniedState } from "@/components/auth/AccessDeniedState";
import type { AdCampaign, ClanSettings, Profile } from "@/types/database";
import { resolveAdminPageGate } from "@/lib/auth/admin-page-gate";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const { tab: requestedTab } = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: me } = user
    ? await supabase.rpc("trc_get_my_profile")
    : { data: null };

  const currentUser = me as unknown as Profile | null;
  const gate = resolveAdminPageGate({
    userId: user?.id,
    role: currentUser?.role,
    required: "clan_admin",
    nextPath: "/admin",
  });

  if (gate.status === "unauthenticated") {
    redirect(gate.signInHref);
  }

  if (gate.status === "forbidden" || !currentUser) {
    return (
      <PageFrame>
        <AccessDeniedState
          required="clan_admin"
          description="The command center is limited to Mumcy Imisi and chief moderators."
        />
      </PageFrame>
    );
  }

  const [
    { data: settings },
    { data: members, error: membersError },
    { data: inquiries },
    { data: verifications },
    { data: campaigns },
    { data: sponsors },
    { data: entitlements },
    { data: settlements },
    m1,
    m2,
    m3,
    m4,
    m5,
    m6,
    m7,
  ] = await Promise.all([
    supabase.from("clan_settings").select("*").eq("id", "trc").maybeSingle(),
    supabase.rpc("trc_admin_list_profiles"),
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
    supabase
      .from("trc_sponsors")
      .select("id, company_name, slug, is_active")
      .order("is_active", { ascending: false })
      .order("company_name", { ascending: true }),
    supabase
      .from("trc_sponsorship_entitlements")
      .select(
        "id, sponsor_id, ad_campaign_id, tier, category_key, exclusive_category, allowed_surfaces, starts_at, ends_at, approved_at, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(30),
    supabase
      .from("trc_ad_revenue_settlements")
      .select(
        "id, sponsor_id, ad_campaign_id, external_reference, projected_ngn, reconciled_ngn, status, reconciled_at, created_at"
      )
      .order("created_at", { ascending: false })
      .limit(30),
      supabase.from("coin_cashout_requests").select("id", { count: "exact", head: true }).in("status", ["pending_transfer", "verifying", "processing_payout"]),
      supabase.from("help_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
      supabase.from("box_applications").select("id", { count: "exact", head: true }).eq("status", "pending"),
      supabase.from("coin_listings").select("id", { count: "exact", head: true }).eq("status", "active"),
      supabase.from("giveaways").select("id", { count: "exact", head: true }).eq("status", "active"),
      supabase.from("posts").select("id", { count: "exact", head: true }),
      supabase
        .from("trc_raffle_draws")
        .select("id", { count: "exact", head: true })
        .in("status", ["scheduled", "open", "closed"])
        .not("draw_at", "is", null),
    ]);

  if (membersError) {
    throw new Error("Unable to load the administrator member roster");
  }

  const isOwner = isPlatformOwnerRole(currentUser.role);
  const initialTab =
    requestedTab === "members" ||
    requestedTab === "approvals" ||
    requestedTab === "affiliates"
      ? requestedTab
      : "studio";
  const metrics = [
    { label: "Registered Accounts", value: (members || []).length, href: null as string | null },
    { label: "Open Cash-Outs", value: m1.count ?? 0, href: "/admin/cashouts" },
    { label: "Help Requests Pending", value: m2.count ?? 0, href: "/help" },
    { label: "Box Applicants Pending", value: m3.count ?? 0, href: "/battles" },
    { label: "Active Coin Listings", value: m4.count ?? 0, href: "/marketplace/buy" },
    { label: "Active Giveaways", value: m5.count ?? 0, href: "/giveaways" },
    ...(isOwner
      ? [
          {
            label: "Raffle draws (open window)",
            value: m7.count ?? 0,
            href: "/admin/finance#raffle-draws" as string | null,
          },
        ]
      : []),
    { label: "Feed Posts", value: m6.count ?? 0, href: "/" },
    { label: "Ad Proposals", value: (inquiries || []).length, href: "/admin?tab=approvals" },
  ];

  return (
    <PageFrame>
    <div className="space-y-6">
      <AdminSubNav viewerRole={currentUser.role} />
      <PageHeader
        eyebrow="Admin"
        title="Executive command center"
        description="Control LIVE status, roles, verifications, broadcasts, and desk queues. Open a linked desk for the full list."
      />
      <section className="trc-card trc-fade-in rounded-3xl p-5 sm:p-6 space-y-4">
        <div>
          <p className="trc-eyebrow">Pulse</p>
          <h2 className="mt-1 font-display text-lg font-bold text-[var(--trc-ink)]">
            Open queues
          </h2>
          <p className="mt-1 text-sm text-[var(--trc-ink-muted)]">
            Counts at a glance. Dive into a desk for the full list.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
          {metrics.map((m) => {
            const row = (
              <div className="trc-row flex items-center justify-between gap-3">
                <span className="text-sm text-[var(--trc-ink-soft)]">{m.label}</span>
                <span className="font-display text-lg font-bold tabular-nums text-[var(--trc-ink)]">
                  {m.value}
                </span>
              </div>
            );
            return m.href ? (
              <Link
                key={m.label}
                href={m.href}
                className="block rounded-xl transition hover:ring-1 hover:ring-[var(--trc-blue)]/40"
              >
                {row}
              </Link>
            ) : (
              <div key={m.label}>{row}</div>
            );
          })}
        </div>
        <div className="trc-chip-row border-t border-[var(--trc-card-border)] pt-3">
          <Link href="/admin/cashouts" className="trc-btn-quiet !min-h-0 !rounded-full !px-3.5 !py-2">
            Cash-outs ({m1.count ?? 0})
          </Link>
          {isOwner ? (
            <Link
              href="/admin/finance#raffle-draws"
              className="trc-btn-quiet !min-h-0 !rounded-full !px-3.5 !py-2"
            >
              Raffle draws ({m7.count ?? 0})
            </Link>
          ) : null}
          <Link href="/admin/audience" className="trc-btn-quiet !min-h-0 !rounded-full !px-3.5 !py-2">
            Audience blast
          </Link>
          <Link href="/clinic" className="trc-btn-quiet !min-h-0 !rounded-full !px-3.5 !py-2">
            Coach clinic
          </Link>
        </div>
      </section>
    <AdminCommandClient
      currentUser={currentUser}
      initialTab={initialTab}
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
      members={(members || []) as unknown as Profile[]}
      inquiries={inquiries || []}
      pendingVerifications={verifications || []}
      campaigns={(campaigns || []) as AdCampaign[]}
      sponsors={(sponsors || []) as Array<{
        id: string;
        company_name: string;
        slug: string;
        is_active: boolean;
      }>}
      entitlements={(entitlements as never[]) || []}
      settlements={(settlements as never[]) || []}
    />
    </div>
    </PageFrame>
  );
}
