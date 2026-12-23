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
  Swords,
  Dices,
  Goal,
  Sparkles,
  Trophy,
  MessageSquare,
  Spade,
  SpellCheck,
  HeartHandshake,
  Compass,
} from "lucide-react";
import {
  isPlatformOwnerRole,
  shouldShowTreasuryNavLink,
} from "@/lib/finance/permissions";
import { isClanAdmin, isClanStaff } from "@/lib/clan-config";
import type { ClanRole } from "@/types/database";

export type OpsGroupId =
  | "live_community"
  | "treasury_draws"
  | "traders_safety"
  | "revenue_growth";

export type OpsNavItem = {
  href: string;
  label: string;
  icon: typeof ShieldAlert;
  group: OpsGroupId;
  exact?: boolean;
  /** When true, only Mumcy Imisi sees the tab (pages redirect others). */
  ownerOnly?: boolean;
  /** When true, requires clan admin (Mumcy Imisi or Chief Moderator), not plain moderator. */
  adminOnly?: boolean;
  /**
   * Treasury desk: owner OR active delegated `can_view_treasury`.
   * Clan admin alone is not enough (isClanAdmin ≠ treasury authority).
   */
  treasuryAccess?: boolean;
  /** Match active state against this path when href includes a hash (e.g. finance#raffle). */
  activePath?: string;
};

export const OPS_GROUP_META: ReadonlyArray<{
  id: OpsGroupId;
  title: string;
}> = [
  { id: "live_community", title: "Live & Community" },
  { id: "treasury_draws", title: "Treasury & Draws" },
  { id: "traders_safety", title: "Traders & Safety" },
  { id: "revenue_growth", title: "Revenue & Growth" },
];

export const ADMIN_OPS_ITEMS: readonly OpsNavItem[] = [
  {
    href: "/admin",
    label: "Command Center",
    icon: ShieldAlert,
    group: "live_community",
    exact: true,
    adminOnly: true,
  },
  {
    href: "/admin/readiness",
    label: "Launch Readiness",
    icon: LayoutDashboard,
    group: "live_community",
    exact: true,
    ownerOnly: true,
  },
  {
    href: "/admin/audience",
    label: "Audience & Diaspora",
    icon: Users,
    group: "live_community",
    adminOnly: true,
  },
  {
    href: "/admin/communications",
    label: "Communications",
    icon: Megaphone,
    group: "live_community",
    adminOnly: true,
  },
  {
    href: "/admin/arena-preview",
    label: "Arena Preview",
    icon: Tv,
    group: "live_community",
    adminOnly: true,
  },
  {
    href: "/admin/chase",
    label: "CHASE Desk",
    icon: Swords,
    group: "live_community",
    adminOnly: true,
  },
  {
    href: "/admin/ludo",
    label: "Ludo Desk",
    icon: Dices,
    group: "live_community",
    adminOnly: true,
  },
  {
    href: "/admin/whot-arena",
    label: "WHOT ARENA Desk",
    icon: Spade,
    group: "live_community",
    adminOnly: true,
  },
  {
    href: "/admin/quiz-arena",
    label: "Quiz Arena Ops",
    icon: Trophy,
    group: "live_community",
    adminOnly: true,
  },
  {
    href: "/admin/board-games",
    label: "Board Games Desk",
    icon: SpellCheck,
    group: "live_community",
    adminOnly: true,
  },
  {
    href: "/admin/penalty-clash",
    label: "Penalty Clash Desk",
    icon: Goal,
    group: "live_community",
    adminOnly: true,
  },
  {
    href: "/admin/boxing",
    label: "Boxing Desk",
    icon: Swords,
    group: "live_community",
    adminOnly: true,
  },
  {
    href: "/admin/connections",
    label: "Connections Desk",
    icon: HeartHandshake,
    group: "traders_safety",
    adminOnly: true,
  },
  {
    href: "/admin/social",
    label: "Social & Photos",
    icon: Users,
    group: "live_community",
    adminOnly: true,
  },
  {
    href: "/admin/progression",
    label: "Levels & Tiers",
    icon: Trophy,
    group: "live_community",
    adminOnly: true,
  },
  {
    href: "/live/stage",
    label: "TV Stage",
    icon: Tv,
    group: "live_community",
  },
  {
    href: "/admin/finance",
    label: "Finance Tower",
    icon: Banknote,
    group: "treasury_draws",
    ownerOnly: true,
  },
  {
    href: "/admin/finance#raffle-draws",
    label: "Raffle Draws",
    icon: Ticket,
    group: "treasury_draws",
    ownerOnly: true,
    activePath: "/admin/finance",
  },
  {
    href: "/admin/platform-raffles",
    label: "Platform Raffles",
    icon: Ticket,
    group: "treasury_draws",
    adminOnly: true,
  },
  {
    href: "/admin/finance#arena-prize-desk",
    label: "Arena Prizes",
    icon: Tv,
    group: "treasury_draws",
    ownerOnly: true,
    activePath: "/admin/finance",
  },
  {
    href: "/admin/treasury",
    label: "Treasury",
    icon: Coins,
    group: "treasury_draws",
    treasuryAccess: true,
  },
  {
    href: "/admin/ajo",
    label: "Ajo Operations",
    icon: Scale,
    group: "treasury_draws",
  },
  {
    href: "/admin/traders",
    label: "Trader KYC",
    icon: BadgeCheck,
    group: "traders_safety",
  },
  {
    href: "/admin/disputes",
    label: "Dispute desk",
    icon: Scale,
    group: "traders_safety",
    ownerOnly: true,
  },
  {
    href: "/admin/japa",
    label: "JAPA desk",
    icon: Compass,
    group: "traders_safety",
    adminOnly: true,
  },
  {
    href: "/admin/resets",
    label: "Password Desk",
    icon: ShieldAlert,
    group: "traders_safety",
  },
  {
    href: "/admin/cashouts",
    label: "Legacy Cash-Out",
    icon: Banknote,
    group: "traders_safety",
    adminOnly: true,
  },
  {
    href: "/admin/messaging",
    label: "DM & Coin Burn",
    icon: MessageSquare,
    group: "traders_safety",
    adminOnly: true,
  },
  {
    href: "/admin/stickers",
    label: "Stickers & Gifts",
    icon: Sparkles,
    group: "revenue_growth",
    adminOnly: true,
  },
  {
    href: "/admin/sponsors",
    label: "Sponsors",
    icon: Building2,
    group: "revenue_growth",
    adminOnly: true,
  },
  {
    href: "/admin/campaigns",
    label: "Promo Campaigns",
    icon: Megaphone,
    group: "revenue_growth",
    adminOnly: true,
  },
  {
    href: "/clinic",
    label: "Clinic Queue",
    icon: Stethoscope,
    group: "revenue_growth",
  },
  {
    href: "/trailers",
    label: "Movie Trailers Studio",
    icon: Clapperboard,
    group: "revenue_growth",
  },
  {
    href: "/marketplace/buy",
    label: "Marketplace",
    icon: Coins,
    group: "revenue_growth",
  },
  {
    href: "/dashboard",
    label: "My Workspace",
    icon: LayoutDashboard,
    group: "revenue_growth",
  },
];

export function defaultOpsHrefForRole(role?: ClanRole | null): string {
  if (isClanAdmin(role)) return "/admin";
  if (isClanStaff(role)) return "/admin/resets";
  return "/";
}

export function filterOpsItems({
  viewerRole = null,
  hasTreasuryAccess = null,
}: {
  viewerRole?: ClanRole | null;
  hasTreasuryAccess?: boolean | null;
}): OpsNavItem[] {
  if (!viewerRole || !isClanStaff(viewerRole)) {
    return [];
  }
  const isOwner = isPlatformOwnerRole(viewerRole);
  const canAdmin = isClanAdmin(viewerRole);
  return ADMIN_OPS_ITEMS.filter((item) => {
    if (item.treasuryAccess) {
      return shouldShowTreasuryNavLink({ role: viewerRole, hasTreasuryAccess });
    }
    if (item.ownerOnly) {
      return isOwner;
    }
    if (item.adminOnly) {
      return canAdmin;
    }
    return true;
  });
}

export function isOpsItemActive(
  item: OpsNavItem,
  allVisible: readonly OpsNavItem[],
  pathname: string,
  hash: string
): boolean {
  const [pathOnly, itemHash] = item.href.split("#");
  const matchPath = item.activePath ?? pathOnly;
  const pathActive = item.exact
    ? pathname === matchPath
    : pathname === matchPath || pathname.startsWith(`${matchPath}/`);

  if (itemHash) {
    return pathActive && hash === itemHash;
  }

  return (
    pathActive &&
    !allVisible.some(
      (other) =>
        other !== item &&
        other.href.includes("#") &&
        (other.activePath ?? other.href.split("#")[0]) === matchPath &&
        hash === other.href.split("#")[1]
    )
  );
}
