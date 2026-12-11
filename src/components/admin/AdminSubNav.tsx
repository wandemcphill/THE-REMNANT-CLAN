"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ShieldAlert,
  Banknote,
  Users,
  Stethoscope,
  Tv,
  LayoutDashboard,
  Clapperboard,
  Coins,
  Building2,
  Megaphone,
  Scale,
  BadgeCheck,
  Ticket,
} from "lucide-react";
import {
  isPlatformOwnerRole,
  shouldShowTreasuryNavLink,
} from "@/lib/finance/permissions";
import type { ClanRole } from "@/types/database";

type AdminTab = {
  href: string;
  label: string;
  icon: typeof ShieldAlert;
  exact?: boolean;
  /** When true, only Mumcy Imisi sees the tab (pages redirect others). */
  ownerOnly?: boolean;
  /**
   * Treasury desk: owner OR active delegated `can_view_treasury`.
   * Clan admin alone is not enough (isClanAdmin ≠ treasury authority).
   */
  treasuryAccess?: boolean;
  /** Match active state against this path when href includes a hash (e.g. finance#raffle). */
  activePath?: string;
};

const ADMIN_TABS: AdminTab[] = [
  { href: "/admin", label: "Command Center", icon: ShieldAlert, exact: true },
  { href: "/admin/finance", label: "Finance Tower", icon: Banknote, ownerOnly: true },
  {
    href: "/admin/finance#raffle-draws",
    label: "Raffle Draws",
    icon: Ticket,
    ownerOnly: true,
    activePath: "/admin/finance",
  },
  {
    href: "/admin/finance#arena-prize-desk",
    label: "Arena Prizes",
    icon: Tv,
    ownerOnly: true,
    activePath: "/admin/finance",
  },
  { href: "/admin/disputes", label: "Dispute desk", icon: Scale, ownerOnly: true },
  { href: "/admin/treasury", label: "Treasury", icon: Coins, treasuryAccess: true },
  { href: "/admin/traders", label: "Trader KYC", icon: BadgeCheck },
  { href: "/admin/sponsors", label: "Sponsors", icon: Building2 },
  { href: "/admin/campaigns", label: "Promo Campaigns", icon: Megaphone },
  { href: "/admin/communications", label: "Communications", icon: Megaphone },
  { href: "/admin/cashouts", label: "Legacy Cash-Out", icon: Banknote },
  { href: "/admin/resets", label: "Password Desk", icon: ShieldAlert },
  { href: "/admin/audience", label: "Audience & Diaspora", icon: Users },
  { href: "/trailers", label: "Movie Trailers Studio", icon: Clapperboard },
  { href: "/marketplace/buy", label: "Marketplace", icon: Coins },
  { href: "/clinic", label: "Clinic Queue", icon: Stethoscope },
  { href: "/live/stage", label: "TV Stage", icon: Tv },
  { href: "/admin/arena-preview", label: "Arena Preview", icon: Tv },
  { href: "/dashboard", label: "My Workspace", icon: LayoutDashboard },
];

export function AdminSubNav({
  viewerRole = null,
  hasTreasuryAccess = null,
}: {
  /** When provided, owner-only tabs are hidden for non-owners. */
  viewerRole?: ClanRole | null;
  /**
   * Pass true on `/admin/treasury` after `canViewTreasuryPage` succeeds so
   * delegated grantees still see the Treasury tab. Other admin pages omit this
   * so bare clan admins without a grant do not get a dead link.
   */
  hasTreasuryAccess?: boolean | null;
}) {
  const pathname = usePathname();
  const [hash, setHash] = useState("");
  const isOwner = isPlatformOwnerRole(viewerRole);
  const tabs = ADMIN_TABS.filter((item) => {
    if (item.treasuryAccess) {
      return shouldShowTreasuryNavLink({ role: viewerRole, hasTreasuryAccess });
    }
    if (!item.ownerOnly) return true;
    // Unknown role (legacy call sites): keep previous visibility.
    if (viewerRole == null) return true;
    return isOwner;
  });

  useEffect(() => {
    const syncHash = () => setHash(window.location.hash.replace(/^#/, ""));
    syncHash();
    window.addEventListener("hashchange", syncHash);
    return () => window.removeEventListener("hashchange", syncHash);
  }, [pathname]);

  return (
    <nav
      aria-label="Executive Suite Navigation"
      className="trc-card trc-chip-row sticky top-2 z-20 mb-6 rounded-2xl p-1.5 backdrop-blur-sm"
    >
      {tabs.map((item) => {
        const Icon = item.icon;
        const [pathOnly, itemHash] = item.href.split("#");
        const matchPath = item.activePath ?? pathOnly;
        const pathActive = item.exact
          ? pathname === matchPath
          : pathname === matchPath || pathname.startsWith(`${matchPath}/`);
        const active = itemHash
          ? pathActive && hash === itemHash
          : pathActive &&
            // Prefer the hash-specific sibling when present on this path.
            !tabs.some(
              (other) =>
                other !== item &&
                other.href.includes("#") &&
                (other.activePath ?? other.href.split("#")[0]) === matchPath &&
                hash === other.href.split("#")[1]
            );

        return (
          <Link
            key={`${item.href}:${item.label}`}
            href={item.href}
            className={`inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl px-3 py-2 text-[11px] font-extrabold transition sm:min-h-11 sm:px-3.5 sm:text-xs ${
              active
                ? "bg-amber-400 text-black shadow"
                : "text-zinc-300 hover:bg-white/5 hover:text-white"
            }`}
          >
            <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
