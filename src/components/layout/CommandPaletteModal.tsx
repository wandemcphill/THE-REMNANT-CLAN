"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Search,
  X,
  ArrowRight,
  Radio,
  Tv,
  Swords,
  BookOpen,
  Gift,
  Coins,
  Banknote,
  Stethoscope,
  GraduationCap,
  UserPlus,
  Crown,
  Building2,
  Globe2,
  Users,
  Images,
  Cake,
  HeartHandshake,
  Target,
  IdCard,
  LayoutDashboard,
  Megaphone,
  Smartphone,
  BellRing,
  Bell,
  ShieldAlert,
  Clapperboard,
  Compass,
  Gamepad2,
} from "lucide-react";
import { isClanAdmin } from "@/lib/clan-config";
import { isPlatformOwnerRole } from "@/lib/finance/permissions";
import type { ClanRole } from "@/types/database";
import { EmptyState } from "@/components/ui/StatePrimitives";

interface CommandItem {
  href: string;
  title: string;
  subtitle: string;
  section: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
  adminOnly?: boolean;
  /** Mumcy Imisi only — not isClanAdmin (treasury is not clan-admin authority). */
  platformOwnerOnly?: boolean;
}

const COMMAND_ITEMS: CommandItem[] = [
  {
    href: "/",
    title: "HQ Home",
    subtitle: "Official Front Page, Leadership, Feed & Sponsors",
    section: "Core HQ",
    keywords: "home feed front page mumcy imisi",
    icon: LayoutDashboard,
  },
  {
    href: "/dashboard",
    title: "My Dashboard & Workspace",
    subtitle: "Points, Wallet, Cash-Outs, Listings & Profile Settings",
    section: "Core HQ",
    keywords: "dashboard workspace profile settings streak",
    icon: LayoutDashboard,
  },
  {
    href: "/live",
    title: "LIVE Companion Dashboard",
    subtitle: "Join @mumcyimisiioluwa LIVE, Arena Chat & Live Voting",
    section: "LIVE & Competitions",
    keywords: "live stream chat tiktok",
    icon: Radio,
  },
  {
    href: "/trailers",
    title: "Movie Trailers & Cinema Premieres",
    subtitle: "Watch uploaded movie trailers & open full movies on YouTube",
    section: "LIVE & Competitions",
    keywords: "movie trailer cinema film youtube video premiere upload",
    icon: Clapperboard,
  },
  {
    href: "/directory",
    title: "Community & Diaspora Member Directory",
    subtitle: "Browse verified profiles by UK, Canada, Nigeria, Lagos & Origin",
    section: "Clan & Growth",
    keywords: "directory community members diaspora uk canada nigeria lagos origin",
    icon: Compass,
  },
  {
    href: "/live/stage",
    title: "TV Stage Mode & Spin-the-Wheel",
    subtitle: "Full-screen TV entertainment wheel, Live Battle Scoreboard & SFX",
    section: "LIVE & Competitions",
    keywords: "stage spin wheel scoreboard soundboard tv entertainment",
    icon: Tv,
  },
  {
    href: "/battles",
    title: "Box Games & Contestant Q&A",
    subtitle: "State, Church (C&S, CAC, CCC), Akewi, Flyers & Voting — not competitive Arena",
    section: "LIVE & Competitions",
    keywords: "box games box battle vote state church contestant flyer",
    icon: Swords,
  },
  {
    href: "/arena",
    title: "Quiz Arena Matchmaking",
    subtitle: "Queue 1v1 / 3-player competitive Quiz Arena (separate from LIVE quizzes)",
    section: "LIVE & Competitions",
    keywords: "arena quiz matchmaking queue duel naija competitive",
    icon: Gamepad2,
  },
  {
    href: "/quizzes",
    title: "Bible Quiz & Fun General Knowledge",
    subtitle: "LIVE companion quizzes & leaderboard — not the Arena queue",
    section: "LIVE & Competitions",
    keywords: "quiz bible trivia general knowledge score live companion",
    icon: BookOpen,
  },
  {
    href: "/giveaways",
    title: "Giveaways & Recharge Card PINs",
    subtitle: "Lucky draws & MTN/Airtel/Glo/9mobile PINs (not the paid TRC raffle)",
    section: "LIVE & Competitions",
    keywords: "giveaway recharge card pin lucky draw loyalty ticket",
    icon: Gift,
  },
  {
    href: "/marketplace/buy",
    title: "TRC Coin Marketplace",
    subtitle: "Buy or sell ledger-backed TRC Coins with verified traders",
    section: "Coins, Cash-Out & Coaching",
    keywords: "buy sell trc coins trader marketplace escrow",
    icon: Coins,
  },
  {
    href: "/wallet",
    title: "TRC Coin Wallet",
    subtitle: "Ordinary, Promotional and Withdrawable Prize balances",
    section: "Coins, Cash-Out & Coaching",
    keywords: "wallet balance ledger escrow trc coin ordinary promotional prize",
    icon: Banknote,
  },
  {
    href: "/wallet/claim",
    title: "Daily Promotional Claim",
    subtitle: "Manually claim 5 Promotional TRC once per Africa/Lagos day",
    section: "Coins, Cash-Out & Coaching",
    keywords: "daily claim promotional trc lagos",
    icon: Gift,
  },
  {
    href: "/notifications",
    title: "Notifications",
    subtitle: "Gifts, votes, follows, features and campaign rewards",
    section: "Community",
    keywords: "notifications alerts gifts votes follows",
    icon: Bell,
  },
  {
    href: "/raffle",
    title: "Weekly TRC Coin Raffle",
    subtitle: "Paid weekday draws with TRC Coins — separate from /giveaways",
    section: "Coins, Cash-Out & Coaching",
    keywords: "raffle draw tickets weekly prize pool trc coin paid",
    icon: Gift,
  },
  {
    href: "/cashout",
    title: "Legacy TikTok Cash-Out (Frozen)",
    subtitle: "Desk frozen during TRC Coin economy rollout",
    section: "Coins, Cash-Out & Coaching",
    keywords: "withdraw cashout convert coins bank naira legacy",
    icon: Banknote,
  },
  {
    href: "/clinic",
    title: "TikTok Coach & LIVE Readiness Clinic",
    subtitle: "Unlock LIVE Studio, Account Audit & Box Host Training",
    section: "Coins, Cash-Out & Coaching",
    keywords: "coach clinic unlock go live audit mentorship",
    icon: Stethoscope,
  },
  {
    href: "/tutorials",
    title: "Mumcy Imisi TikTok Academy",
    subtitle: "Step-by-step video guides on TikTok withdrawals & LIVE",
    section: "Coins, Cash-Out & Coaching",
    keywords: "tutorials academy videos how to learn",
    icon: GraduationCap,
  },
  {
    href: "/referrals",
    title: "Invite Friends & Top Recruiters (+50 Pts)",
    subtitle: "Copy your ?ref= link & earn points + loyalty tickets",
    section: "Community & Growth",
    keywords: "invite referral share link leaderboard",
    icon: UserPlus,
  },
  {
    href: "/gifters",
    title: "Top Gifters & Destiny Helpers Hall",
    subtitle: "Weekly, Monthly & All-Time Gifters + Box Blessers",
    section: "Community & Growth",
    keywords: "gifters destiny helpers leaderboard coins",
    icon: Crown,
  },
  {
    href: "/partners",
    title: "Corporate Partners & Sponsors",
    subtitle: "Explore official TRC partner businesses & catalogs",
    section: "Community & Growth",
    keywords: "partners sponsors businesses products",
    icon: Building2,
  },
  {
    href: "/affiliates",
    title: "Affiliate Creator Hub",
    subtitle: "Partner TikTok Box Hosts, schedules & communities",
    section: "Community & Growth",
    keywords: "affiliates creators hosts",
    icon: Globe2,
  },
  {
    href: "/subscribers",
    title: "Verified Subscribers Roll",
    subtitle: "Official TikTok Subscribers list & 1-tap verification",
    section: "Community & Growth",
    keywords: "subscribers verify list",
    icon: Users,
  },
  {
    href: "/albums",
    title: "Photo Albums & Short Clips",
    subtitle: "Community gallery, multi-photo lightbox & ≤2-min clips",
    section: "Community & Growth",
    keywords: "photos albums videos gallery media",
    icon: Images,
  },
  {
    href: "/birthdays",
    title: "Clan Birthdays & Wishes",
    subtitle: "Celebrate today's & upcoming Clan birthdays",
    section: "Community & Growth",
    keywords: "birthday celebrants wishes",
    icon: Cake,
  },
  {
    href: "/help",
    title: "Community Help Segment",
    subtitle: "Submit welfare/business support requests & view queue",
    section: "Community & Growth",
    keywords: "help support welfare assistance",
    icon: HeartHandshake,
  },
  {
    href: "/missions",
    title: "Daily Mission Center",
    subtitle: "Complete daily & live tasks for Loyalty Points",
    section: "Community & Growth",
    keywords: "missions tasks points rewards",
    icon: Target,
  },
  {
    href: "/passport",
    title: "Clan Passport & Anti-Copy Seal Studio",
    subtitle: "Download your serialized TikTok profile ring & badge",
    section: "Core HQ",
    keywords: "passport seal badge ring verify",
    icon: IdCard,
  },
  {
    href: "/alerts",
    title: "WhatsApp & Email Show Alert Preferences",
    subtitle: "Opt in or opt out of direct LIVE stream links anytime",
    section: "Core HQ",
    keywords: "alerts whatsapp email opt in unsubscribe",
    icon: BellRing,
  },
  {
    href: "/advertise",
    title: "Advertise With TRC",
    subtitle: "Sponsorship tiers, reach metrics & campaign proposals",
    section: "Business & App",
    keywords: "advertise sponsor ads",
    icon: Megaphone,
  },
  {
    href: "/download",
    title: "Download TRC Mobile App",
    subtitle: "1-Tap Android install, APK download & iOS guide",
    section: "Business & App",
    keywords: "download app android ios apk install",
    icon: Smartphone,
  },
  {
    href: "/admin",
    title: "Executive Command Center (Admin)",
    subtitle: "LIVE controls, verifications, roles & broadcasts",
    section: "Staff Operations",
    keywords: "admin command roles broadcast",
    icon: ShieldAlert,
    adminOnly: true,
  },
  {
    href: "/admin/cashouts",
    title: "Coin-to-Cash Payout Desk (Admin)",
    subtitle: "Verify coin transfers, pay out & set live NGN/USD/GBP rates",
    section: "Staff Operations",
    keywords: "admin cashout payout rates",
    icon: Banknote,
    adminOnly: true,
  },
  {
    href: "/messages",
    title: "Direct Messages Inbox",
    subtitle: "Private 1-on-1 leadership & partner direct line",
    section: "Core HQ",
    keywords: "messages dm chat inbox mumcy founder",
    icon: Bell,
  },
  {
    href: "/wallet/campaigns",
    title: "Promotional Coin Campaigns",
    subtitle: "Browse active promotional campaigns & submit evidence",
    section: "Coins, Cash-Out & Coaching",
    keywords: "campaigns promo promotional coin earn tasks",
    icon: Target,
  },
  {
    href: "/marketplace/sell",
    title: "Sell Withdrawable Prize TRC",
    subtitle: "Sell withdrawable prize TRC Coins to verified traders",
    section: "Coins, Cash-Out & Coaching",
    keywords: "sell withdrawable prize coin trader p2p",
    icon: Coins,
  },
  {
    href: "/trader/offers",
    title: "Trader Offers Desk",
    subtitle: "Manage verified P2P buy & sell offers",
    section: "Trader Operations",
    keywords: "trader offers p2p inventory",
    icon: Coins,
  },
  {
    href: "/trader/orders",
    title: "Trader Orders Desk",
    subtitle: "Process active P2P escrow orders",
    section: "Trader Operations",
    keywords: "trader orders escrow proof release",
    icon: Banknote,
  },
  {
    href: "/trader/wholesale",
    title: "Trader Wholesale Purchase",
    subtitle: "Acquire platform wholesale TRC at official rate",
    section: "Trader Operations",
    keywords: "trader wholesale paystack korapay coin",
    icon: Banknote,
  },
  {
    href: "/admin/audience",
    title: "Audience Demographics & LIVE Blast (Admin)",
    subtitle: "Gender/Age breakdown, CSV export & WhatsApp/Email blast",
    section: "Staff Operations",
    keywords: "admin audience crm csv email whatsapp blast",
    icon: Users,
    adminOnly: true,
  },
  {
    href: "/admin/finance",
    title: "Finance Control Tower (Admin)",
    subtitle: "Ledger supply, payment gateways & finance operations",
    section: "Staff Operations",
    keywords: "admin finance ledger gateway providers",
    icon: Banknote,
    adminOnly: true,
  },
  {
    href: "/admin/finance#raffle-draws",
    title: "Raffle Draw Desk (Admin)",
    subtitle: "Generate, process due, settle, cancel & commit-reveal auditor",
    section: "Staff Operations",
    keywords:
      "admin raffle draw settle cancel seed fee generate process due orphan auditor commit reveal",
    icon: Banknote,
    platformOwnerOnly: true,
  },
  {
    href: "/admin/finance#raffle-auditor",
    title: "Raffle Commit-Reveal Auditor (Admin)",
    subtitle: "Verify seed commit, snapshot hash, and recomputed winners",
    section: "Staff Operations",
    keywords: "admin raffle auditor commit reveal snapshot winners verify",
    icon: Banknote,
    platformOwnerOnly: true,
  },
  {
    href: "/admin/treasury",
    title: "Treasury & Delegation Desk (Admin)",
    subtitle: "Supply reconciliation, transfers & finance settings",
    section: "Staff Operations",
    keywords: "admin treasury supply reconciliation settings",
    icon: Banknote,
    platformOwnerOnly: true,
  },
  {
    href: "/admin/traders",
    title: "Trader KYC Review Desk (Admin)",
    subtitle: "Approve or review TRC Coin trader KYC applications",
    section: "Staff Operations",
    keywords: "admin traders kyc review documents",
    icon: Users,
    adminOnly: true,
  },
  {
    href: "/admin/disputes",
    title: "P2P Escrow Disputes Desk (Admin)",
    subtitle: "Resolve contested marketplace escrow orders",
    section: "Staff Operations",
    keywords: "admin disputes p2p escrow resolve",
    icon: ShieldAlert,
    adminOnly: true,
  },
  {
    href: "/admin/communications",
    title: "Communications Hub (Admin)",
    subtitle: "Outbox health, channel budgets & delivery logs",
    section: "Staff Operations",
    keywords: "admin communications push sms email whatsapp",
    icon: BellRing,
    adminOnly: true,
  },
  {
    href: "/admin/sponsors",
    title: "Sponsors & Company Treasury (Admin)",
    subtitle: "Manage approved sponsors & company prize funding",
    section: "Staff Operations",
    keywords: "admin sponsors company treasury",
    icon: Building2,
    adminOnly: true,
  },
  {
    href: "/admin/campaigns",
    title: "Promotional Campaigns Review (Admin)",
    subtitle: "Manage campaigns & review evidence submissions",
    section: "Staff Operations",
    keywords: "admin campaigns promotional review",
    icon: Target,
    adminOnly: true,
  },
  {
    href: "/admin/arena-preview",
    title: "Live Arena & 6-Game Rehearsal Studio (Admin)",
    subtitle: "Test dual-mode Broadcast & Low-Data views across all 6 Arena games",
    section: "Staff Operations",
    keywords: "admin arena preview rehearsalnaija quiz penalty clash dice race drop zone",
    icon: Target,
    adminOnly: true,
  },
];

export function CommandPaletteModal({
  open,
  onClose,
  userRole,
}: {
  open: boolean;
  onClose: () => void;
  userRole?: ClanRole | null;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const visibleItems = useMemo(() => {
    const canAdmin = isClanAdmin(userRole || undefined);
    const isOwner = isPlatformOwnerRole(userRole);
    const q = query.trim().toLowerCase();
    return COMMAND_ITEMS.filter((item) => {
      if (item.platformOwnerOnly && !isOwner) return false;
      if (item.adminOnly && !canAdmin) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.keywords.includes(q) ||
        item.section.toLowerCase().includes(q)
      );
    });
  }, [query, userRole]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setActiveIndex((prev) =>
          visibleItems.length > 0 ? (prev + 1) % visibleItems.length : 0
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setActiveIndex((prev) =>
          visibleItems.length > 0
            ? (prev - 1 + visibleItems.length) % visibleItems.length
            : 0
        );
      } else if (e.key === "Enter" && visibleItems[activeIndex]) {
        e.preventDefault();
        router.push(visibleItems[activeIndex].href);
        onClose();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, visibleItems, activeIndex, router, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/75 backdrop-blur-md p-3 sm:pt-20">
      <div
        className="fixed inset-0"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="trc-card-glow trc-fade-in relative z-10 w-full max-w-2xl rounded-3xl border border-amber-400/45 overflow-hidden shadow-2xl">
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3.5">
          <Search className="h-4 w-4 text-amber-300 shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump anywhere — search Quizzes, Cash-Out, Flyers, Destiny Helpers, Coaching..."
            className="flex-1 bg-transparent text-sm text-white placeholder:text-zinc-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="max-h-[62vh] overflow-y-auto p-2.5 space-y-1">
          {visibleItems.length === 0 ? (
            <EmptyState title={`No matching TRC page or tool for “${query}”.`} />
          ) : (
            visibleItems.map((item, idx) => {
              const Icon = item.icon;
              const selected = idx === activeIndex;
              return (
                <button
                  key={item.href}
                  type="button"
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => {
                    router.push(item.href);
                    onClose();
                  }}
                  className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-left transition cursor-pointer ${
                    selected
                      ? "bg-amber-400/15 border border-amber-400/40"
                      : "border border-transparent hover:bg-white/5"
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-black/45 border border-white/10 text-amber-300">
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-xs sm:text-sm font-extrabold text-white truncate">
                          {item.title}
                        </span>
                        <span className="hidden sm:inline-block rounded-md bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-zinc-400">
                          {item.section}
                        </span>
                      </div>
                      <div className="text-[11px] text-zinc-400 truncate">
                        {item.subtitle}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="h-3.5 w-3.5 text-amber-300 shrink-0" />
                </button>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-white/10 px-4 py-2 text-[10px] text-zinc-400">
          <span>↑↓ Navigate · Enter to Open · Esc to Close</span>
          <span className="font-mono text-amber-300">Ctrl / ⌘ + K</span>
        </div>
      </div>
    </div>
  );
}
