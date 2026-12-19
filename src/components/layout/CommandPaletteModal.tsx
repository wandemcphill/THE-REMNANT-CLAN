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
  Dices,
  Goal,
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
  Bus,
  Gamepad2,
  Sparkles,
  Trophy,
  Spade,
  SpellCheck,
  Grid2x2,
} from "lucide-react";
import { isClanAdmin, isClanStaff } from "@/lib/clan-config";
import {
  isPlatformOwnerRole,
  shouldShowTreasuryNavLink,
} from "@/lib/finance/permissions";
import type { ClanRole } from "@/types/database";
import { EmptyState } from "@/components/ui/StatePrimitives";

interface CommandItem {
  href: string;
  title: string;
  subtitle: string;
  section: "Community" | "Live & Games" | "Wallet" | "Admin";
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
  staffOnly?: boolean;
  adminOnly?: boolean;
  traderOnly?: boolean;
  treasuryAccess?: boolean;
  /** Mumcy Imisi only — not isClanAdmin (treasury is not clan-admin authority). */
  platformOwnerOnly?: boolean;
}

const COMMAND_ITEMS: CommandItem[] = [
  {
    href: "/",
    title: "TRC Platform Home",
    subtitle: "Play. Compete. Connect. Build. — All 10 TRC Products",
    section: "Community",
    keywords: "home landing products games quiz connections host coin raffle ajo shop advertise",
    icon: LayoutDashboard,
  },
  {
    href: "/games",
    title: "TRC Games Hub (9 Playable Games)",
    subtitle: "Ludo 3D, Property Tycoon, WHOT Arena, Scrabble, Checkers, Drop Zone, Penalty Clash, Danfo & JAPA",
    section: "Live & Games",
    keywords: "games catalogue hub ludo tycoon whot scrabble checkers drop zone penalty clash danfo japa",
    icon: Gamepad2,
  },
  {
    href: "/host",
    title: "Platform Host Hub",
    subtitle: "LIVE shows, Box Battles, TV Stage wheel, Quiz Studio, Gift-Stage, Creator Clinic & Affiliates",
    section: "Live & Games",
    keywords: "platform host creator live stage wheel clinic affiliate studio box battles",
    icon: Radio,
  },
  {
    href: "/community",
    title: "TRC Community HQ",
    subtitle: "Mumcy Imisi Official HQ, Leadership, Clan Feed, Birthdays, Trailers & Sponsors",
    section: "Community",
    keywords: "community clan hq mumcy imisi leadership feed birthdays trailers sponsors",
    icon: Users,
  },
  {
    href: "/feed",
    title: "Social Activity Feed & Player Discovery",
    subtitle: "Follow players, browse achievements, discover rivals & manage favourites",
    section: "Community",
    keywords: "feed social activity follow favourites discover players",
    icon: Sparkles,
  },
  {
    href: "/stickers",
    title: "TRC Sticker & Gift Shop",
    subtitle: "Unlock Nigerian slang sticker packs & send appreciation gifts",
    section: "Community",
    keywords: "stickers shop packs emojis slang gifts",
    icon: Sparkles,
  },
  {
    href: "/directory",
    title: "Clan Directory & Diaspora",
    subtitle: "Browse verified profiles by UK, Canada, Nigeria, Lagos & Origin",
    section: "Community",
    keywords: "directory community members diaspora uk canada nigeria lagos origin",
    icon: Compass,
  },
  {
    href: "/gifters",
    title: "Top Gifters & Destiny Helpers Hall",
    subtitle: "Weekly, Monthly & All-Time Gifters + Box Blessers",
    section: "Community",
    keywords: "gifters destiny helpers leaderboard coins",
    icon: Crown,
  },
  {
    href: "/subscribers",
    title: "Verified Subscribers Roll",
    subtitle: "Official TikTok Subscribers list & 1-tap verification",
    section: "Community",
    keywords: "subscribers verify list",
    icon: Users,
  },
  {
    href: "/partners",
    title: "Corporate Partners & Sponsors",
    subtitle: "Explore official TRC partner businesses & catalogs",
    section: "Community",
    keywords: "partners sponsors businesses products",
    icon: Building2,
  },
  {
    href: "/affiliates",
    title: "Affiliate Creator Hub",
    subtitle: "Partner TikTok Box Hosts, schedules & communities",
    section: "Community",
    keywords: "affiliates creators hosts",
    icon: Globe2,
  },
  {
    href: "/birthdays",
    title: "Clan Birthdays & Wishes",
    subtitle: "Celebrate today's & upcoming Clan birthdays",
    section: "Community",
    keywords: "birthday celebrants wishes",
    icon: Cake,
  },
  {
    href: "/trailers",
    title: "Movie Trailers & Cinema Premieres",
    subtitle: "Watch uploaded movie trailers & open full movies on YouTube",
    section: "Community",
    keywords: "movie trailer cinema film youtube video premiere upload",
    icon: Clapperboard,
  },
  {
    href: "/albums",
    title: "Photo Albums & Short Clips",
    subtitle: "Community gallery, multi-photo lightbox & ≤2-min clips",
    section: "Community",
    keywords: "photos albums videos gallery media",
    icon: Images,
  },
  {
    href: "/clinic",
    title: "TikTok Coach & LIVE Readiness Clinic",
    subtitle: "Unlock LIVE Studio, Account Audit & Box Host Training",
    section: "Community",
    keywords: "coach clinic unlock go live audit mentorship",
    icon: Stethoscope,
  },
  {
    href: "/tutorials",
    title: "Mumcy Imisi TikTok Academy",
    subtitle: "Step-by-step video guides on TikTok withdrawals & LIVE",
    section: "Community",
    keywords: "tutorials academy videos how to learn",
    icon: GraduationCap,
  },
  {
    href: "/help",
    title: "Community Help Segment",
    subtitle: "Submit welfare/business support requests & view queue",
    section: "Community",
    keywords: "help support welfare assistance",
    icon: HeartHandshake,
  },
  {
    href: "/passport",
    title: "Clan Passport & Anti-Copy Seal Studio",
    subtitle: "Download your serialized TikTok profile ring & badge",
    section: "Community",
    keywords: "passport seal badge ring verify",
    icon: IdCard,
  },
  {
    href: "/dashboard",
    title: "Me & Workspace",
    subtitle: "Points, Loyalty tickets, Streaks, Cash-Outs & Activity",
    section: "Community",
    keywords: "dashboard workspace profile streak",
    icon: LayoutDashboard,
  },
  {
    href: "/notifications",
    title: "Notifications Inbox",
    subtitle: "Gifts, votes, follows, features and campaign rewards",
    section: "Community",
    keywords: "notifications alerts gifts votes follows",
    icon: Bell,
  },
  {
    href: "/alerts",
    title: "WhatsApp & Email Show Alerts",
    subtitle: "Opt in or opt out of direct LIVE stream links anytime",
    section: "Community",
    keywords: "alerts whatsapp email opt in unsubscribe",
    icon: BellRing,
  },
  {
    href: "/messages",
    title: "Direct Messages Inbox",
    subtitle: "Private 1-on-1 leadership & partner direct line",
    section: "Community",
    keywords: "messages dm chat inbox mumcy founder",
    icon: Bell,
  },
  {
    href: "/advertise",
    title: "Advertise With TRC",
    subtitle: "Sponsorship tiers, reach metrics & campaign proposals",
    section: "Community",
    keywords: "advertise sponsor ads",
    icon: Megaphone,
  },
  {
    href: "/download",
    title: "Download TRC Mobile App",
    subtitle: "1-Tap Android install, APK download & iOS guide",
    section: "Community",
    keywords: "download app android ios apk install",
    icon: Smartphone,
  },
  {
    href: "/live",
    title: "LIVE Companion & Chat Lounge",
    subtitle: "Join @mumcyimisiioluwa LIVE, Arena Chat & Live Voting",
    section: "Live & Games",
    keywords: "live stream chat tiktok",
    icon: Radio,
  },
  {
    href: "/live/stage",
    title: "TV Stage Mode & Spin-the-Wheel",
    subtitle: "Full-screen TV entertainment wheel, Live Battle Scoreboard & SFX",
    section: "Live & Games",
    keywords: "stage spin wheel scoreboard soundboard tv entertainment",
    icon: Tv,
  },
  {
    href: "/chase",
    title: "CHASE Trivia Pursuit",
    subtitle: "Solo practice & multiplayer hot-seat trivia chase across 18 fields",
    section: "Live & Games",
    keywords: "chase trivia pursuit hot seat solo practice multiplayer",
    icon: Swords,
  },
  {
    href: "/property-tycoon",
    title: "Lagos Property Tycoon",
    subtitle: "3D multiplayer Lagos property board game with spectators and tournaments",
    section: "Live & Games",
    keywords: "property tycoon monopoly lagos board game plots omo onile agbero tournament spectate",
    icon: Building2,
  },
  {
    href: "/ludo",
    title: "Ludo 3D",
    subtitle: "Classic and Naija Ludo: quick play, computer, private rooms, tournaments and themes",
    section: "Live & Games",
    keywords: "ludo dice naija classic board game quick play computer rooms tournament themes statistics history",
    icon: Dices,
  },
  {
    href: "/games/whot-arena",
    title: "WHOT ARENA",
    subtitle: "Nigerian Whot in 3D: practise vs computer, quick matches, rooms, competitions and tournaments",
    section: "Live & Games",
    keywords: "whot card game nigerian arena 3d quick match rooms competition tournament spectate leaderboard",
    icon: Spade,
  },
  {
    href: "/games/scrabble",
    title: "Scrabble",
    subtitle: "Solo, rooms, wagers, and a private-rack spectator view",
    section: "Live & Games",
    keywords: "scrabble words tiles board game wager leaderboard",
    icon: SpellCheck,
  },
  {
    href: "/games/checkers",
    title: "Checkers",
    subtitle: "English 8×8 and international 10×10, solo or wagered",
    section: "Live & Games",
    keywords: "checkers draughts board game 8x8 10x10 wager spectate",
    icon: Grid2x2,
  },
  {
    href: "/penalty-clash",
    title: "Penalty Clash",
    subtitle: "3D penalty shootouts: computer, private rooms, career and tournaments with trophies",
    section: "Live & Games",
    keywords: "penalty clash football soccer shootout goalkeeper career tournament trophy rooms",
    icon: Goal,
  },
  {
    href: "/connections",
    title: "Connections",
    subtitle: "Love, friends, Nikah, requests, events, introductions and Blueprint for adults 18+",
    section: "Live & Games",
    keywords: "connections dating love friends nikah marriage requests events hangout rave club travel introductions blueprint wali match",
    icon: HeartHandshake,
  },
  {
    href: "/leaderboards",
    title: "Per-Game Leaderboards & Player Level",
    subtitle: "Weekly, seasonal & all-time rankings for Chase, Quiz Arena & Box Games",
    section: "Live & Games",
    keywords: "leaderboards ranks rating chase quiz glicko player level",
    icon: Trophy,
  },
  {
    href: "/battles",
    title: "Box Games & Contestant Q&A",
    subtitle: "State, Church (C&S, CAC, CCC), Akewi, Flyers & Voting",
    section: "Live & Games",
    keywords: "box games box battle vote state church contestant flyer",
    icon: Swords,
  },
  {
    href: "/danfo",
    title: "TRC Danfo",
    subtitle: "Lagos commercial transport career. Uses your TRC sign-in. In-game naira is not TRC Coins.",
    section: "Live & Games",
    keywords: "danfo keke lagos drive transport bus career",
    icon: Bus,
  },
  {
    href: "/japa",
    title: "JAPA",
    subtitle: "Living human world (Phase 0 proof). Uses your TRC sign-in. Not connected to TRC Coins.",
    section: "Live & Games",
    keywords: "japa life sim world character city ara",
    icon: Globe2,
  },
  {
    href: "/arena",
    title: "6-Game Competitive Quiz Arena",
    subtitle: "Queue 1v1 / 3-player competitive matches (separate from LIVE quizzes)",
    section: "Live & Games",
    keywords: "arena quiz matchmaking queue duel naija competitive",
    icon: Gamepad2,
  },
  {
    href: "/arena/drop-zone",
    title: "Drop Zone (3D Coin Pusher)",
    subtitle: "Play 1v1 multiplayer, Solo vs Computer, Daily Seeded Open, or Watch Live",
    section: "Live & Games",
    keywords: "drop zone coin pusher 3d arcade solo daily tournament private room spectate",
    icon: Coins,
  },
  {
    href: "/quizzes",
    title: "Bible Quiz & Fun General Knowledge",
    subtitle: "LIVE companion quizzes & leaderboard",
    section: "Live & Games",
    keywords: "quiz bible trivia general knowledge score live companion",
    icon: BookOpen,
  },
  {
    href: "/giveaways",
    title: "Giveaways & Recharge Card PINs",
    subtitle: "Lucky draws & MTN/Airtel/Glo/9mobile PINs (not paid /raffle)",
    section: "Live & Games",
    keywords: "giveaway recharge card pin lucky draw loyalty ticket",
    icon: Gift,
  },
  {
    href: "/missions",
    title: "Daily Mission Center",
    subtitle: "Complete daily & live tasks for Loyalty Points",
    section: "Live & Games",
    keywords: "missions tasks points rewards",
    icon: Target,
  },
  {
    href: "/recap",
    title: "Nightly Recap",
    subtitle: "Latest Box Game champions, top gifters & show clips",
    section: "Live & Games",
    keywords: "recap nightly winners clips",
    icon: Clapperboard,
  },
  {
    href: "/wallet",
    title: "TRC Coin Wallet",
    subtitle: "Ordinary, Promotional and Withdrawable Prize balances",
    section: "Wallet",
    keywords: "wallet balance ledger escrow trc coin ordinary promotional prize",
    icon: Banknote,
  },
  {
    href: "/wallet/claim",
    title: "Daily Promotional Claim (+5 TRC)",
    subtitle: "Manually claim 5 Promotional TRC once per Africa/Lagos day",
    section: "Wallet",
    keywords: "daily claim promotional trc lagos",
    icon: Gift,
  },
  {
    href: "/marketplace/buy",
    title: "Buy TRC Coins (P2P Market)",
    subtitle: "Buy ledger-backed TRC Coins with verified traders",
    section: "Wallet",
    keywords: "buy trc coins trader marketplace escrow",
    icon: Coins,
  },
  {
    href: "/marketplace/sell",
    title: "Sell Withdrawable Prize TRC",
    subtitle: "Sell withdrawable prize TRC Coins to verified traders",
    section: "Wallet",
    keywords: "sell withdrawable prize coin trader p2p",
    icon: Coins,
  },
  {
    href: "/marketplace/orders",
    title: "My P2P Coin Orders",
    subtitle: "Track active escrow trades, upload payment proof & dispute orders",
    section: "Wallet",
    keywords: "orders escrow trades history marketplace receipts",
    icon: Banknote,
  },
  {
    href: "/cashout",
    title: "Legacy Cash-Out Hub",
    subtitle: "View legacy cash-out status & historical withdrawal requests",
    section: "Wallet",
    keywords: "cashout withdraw bank naira payout",
    icon: Banknote,
  },
  {
    href: "/traders/apply",
    title: "Apply as Verified TRC Trader",
    subtitle: "Submit KYC verification to trade TRC Coins on the P2P marketplace",
    section: "Wallet",
    keywords: "trader apply kyc merchant vendor p2p",
    icon: UserPlus,
  },
  {
    href: "/raffle",
    title: "Weekly TRC Coin Raffle (18+)",
    subtitle: "Paid weekday draws with TRC Coins — separate from /giveaways",
    section: "Wallet",
    keywords: "raffle draw tickets weekly prize pool trc coin paid",
    icon: Gift,
  },
  {
    href: "/ajo",
    title: "TRC Ajo / Isusu Savings Circles",
    subtitle: "Group rotational savings rooms, Rescue Seat, Ajo Flex & payout schedules",
    section: "Wallet",
    keywords: "ajo isusu savings circle payout schedule swap flex rescue seat trc coin",
    icon: Coins,
  },
  {
    href: "/wallet/campaigns",
    title: "Promotional Coin Campaigns",
    subtitle: "Browse active promotional campaigns & submit evidence",
    section: "Wallet",
    keywords: "campaigns promo promotional coin earn tasks",
    icon: Target,
  },
  {
    href: "/referrals",
    title: "Invite Friends & Top Recruiters",
    subtitle: "Copy your ?ref= link & earn points + loyalty tickets",
    section: "Wallet",
    keywords: "invite referral share link leaderboard",
    icon: UserPlus,
  },
  {
    href: "/trader/dashboard",
    title: "Trader Console",
    subtitle: "Offers, Orders, Buyback & Wholesale (₦0.80)",
    section: "Wallet",
    keywords: "trader offers orders p2p wholesale",
    icon: Coins,
    traderOnly: true,
  },
  {
    href: "/admin",
    title: "Executive Command Center",
    subtitle: "LIVE controls, verifications, roles & broadcasts",
    section: "Admin",
    keywords: "admin command roles broadcast",
    icon: ShieldAlert,
    adminOnly: true,
  },
  {
    href: "/admin/finance",
    title: "Finance Control Tower",
    subtitle: "Ledger supply, payment gateways & raffle draw desk",
    section: "Admin",
    keywords: "admin finance ledger gateway providers raffle",
    icon: Banknote,
    platformOwnerOnly: true,
  },
  {
    href: "/admin/treasury",
    title: "Treasury & Delegation Desk",
    subtitle: "Supply reconciliation, transfers & finance settings",
    section: "Admin",
    keywords: "admin treasury supply reconciliation settings",
    icon: Banknote,
    treasuryAccess: true,
  },
  {
    href: "/admin/traders",
    title: "Trader KYC Review Desk",
    subtitle: "Approve or review TRC Coin trader KYC applications",
    section: "Admin",
    keywords: "admin traders kyc review documents",
    icon: Users,
    staffOnly: true,
  },
  {
    href: "/admin/resets",
    title: "Staff Password Reset Desk",
    subtitle: "Approve & generate temporary passwords for member reset requests",
    section: "Admin",
    keywords: "admin resets password recovery staff desk",
    icon: ShieldAlert,
    staffOnly: true,
  },
  {
    href: "/admin/cashouts",
    title: "Legacy Cash-Out Desk",
    subtitle: "Review and settle legacy cash-out requests & thresholds",
    section: "Admin",
    keywords: "admin cashouts payout desk legacy",
    icon: Banknote,
    adminOnly: true,
  },
  {
    href: "/admin/disputes",
    title: "P2P Escrow Disputes Desk",
    subtitle: "Resolve contested marketplace escrow orders",
    section: "Admin",
    keywords: "admin disputes p2p escrow resolve",
    icon: ShieldAlert,
    platformOwnerOnly: true,
  },
  {
    href: "/admin/ajo",
    title: "TRC Ajo Operations Console",
    subtitle: "Risk radar, appeals, reconciliation, Rescue Seat intervention & audit logs",
    section: "Admin",
    keywords: "admin ajo isusu risk radar reconciliation appeals audit restrictions",
    icon: Banknote,
    staffOnly: true,
  },
  {
    href: "/admin/audience",
    title: "Audience Demographics & Blast",
    subtitle: "Gender/Age breakdown, CSV export & WhatsApp/Email blast",
    section: "Admin",
    keywords: "admin audience crm csv email whatsapp blast",
    icon: Users,
    adminOnly: true,
  },
  {
    href: "/admin/communications",
    title: "Communications Hub",
    subtitle: "Outbox health, channel budgets & delivery logs",
    section: "Admin",
    keywords: "admin communications push sms email whatsapp",
    icon: BellRing,
    adminOnly: true,
  },
  {
    href: "/admin/sponsors",
    title: "Sponsors & Company Treasury",
    subtitle: "Manage approved sponsors & company prize funding",
    section: "Admin",
    keywords: "admin sponsors company treasury",
    icon: Building2,
    adminOnly: true,
  },
  {
    href: "/admin/campaigns",
    title: "Promotional Campaigns Review",
    subtitle: "Manage campaigns & review evidence submissions",
    section: "Admin",
    keywords: "admin campaigns promotional review",
    icon: Target,
    adminOnly: true,
  },
  {
    href: "/admin/arena-preview",
    title: "Live Arena & 6-Game Rehearsal",
    subtitle: "Test dual-mode Broadcast & Low-Data views across all 6 Arena games",
    section: "Admin",
    keywords: "admin arena preview rehearsal quiz penalty clash dice race drop zone",
    icon: Target,
    adminOnly: true,
  },
  {
    href: "/admin/ludo",
    title: "Ludo Operations Desk",
    subtitle: "Rulesets, fees, themes, live matches, rooms, tournaments & ledger trail",
    section: "Admin",
    keywords: "admin ludo dice rooms tournaments themes revenue treasury burn",
    icon: Dices,
    adminOnly: true,
  },
  {
    href: "/admin/whot-arena",
    title: "WHOT ARENA Operations Desk",
    subtitle: "Online switch, paid-table gate, escrow health, eligibility, suspensions & disputes",
    section: "Admin",
    keywords: "admin whot arena cards escrow stakes eligibility suspensions disputes",
    icon: Spade,
    adminOnly: true,
  },
  {
    href: "/admin/chase",
    title: "CHASE Operations Desk",
    subtitle: "Question bank approval, scoring defaults & challenge reports",
    section: "Admin",
    keywords: "admin chase questions scoring challenge disputes",
    icon: Swords,
    adminOnly: true,
  },
  {
    href: "/admin/social",
    title: "Social & Photo Safety Desk",
    subtitle: "Uploaded photo reports, follower milestones & integrity watchlist",
    section: "Admin",
    keywords: "admin social photos reports followers milestones",
    icon: Users,
    adminOnly: true,
  },
  {
    href: "/admin/stickers",
    title: "Stickers & Simple Gifts Desk",
    subtitle: "Native Nigerian slang review, sticker pack pricing & gift catalogue",
    section: "Admin",
    keywords: "admin stickers slang packs gifts verification",
    icon: Sparkles,
    adminOnly: true,
  },
  {
    href: "/admin/messaging",
    title: "DM Access & Coin Burn Desk",
    subtitle: "Progressive stage thresholds, paid pass pricing & burn reconciliation",
    section: "Admin",
    keywords: "admin messaging dm burn reconciliation bundles reports",
    icon: Coins,
    adminOnly: true,
  },
  {
    href: "/admin/progression",
    title: "Levels & Gifter Tiers Desk",
    subtitle: "Level 0-70 Glicko-2 rules, gifter thresholds & boosting anomalies",
    section: "Admin",
    keywords: "admin progression level 70 gifter tiers rating anomalies",
    icon: Trophy,
    adminOnly: true,
  },
];

const SECTION_BADGE_STYLE: Record<CommandItem["section"], string> = {
  Community: "bg-indigo-500/20 text-indigo-200 border-indigo-400/30",
  "Live & Games": "bg-rose-500/20 text-rose-200 border-rose-400/30",
  Wallet: "bg-emerald-500/20 text-emerald-200 border-emerald-400/30",
  Admin: "bg-blue-500/20 text-blue-200 border-blue-400/30",
};

export function CommandPaletteModal({
  open,
  onClose,
  userRole,
  isApprovedTrader = false,
  hasTreasuryAccess = false,
}: {
  open: boolean;
  onClose: () => void;
  userRole?: ClanRole | null;
  isApprovedTrader?: boolean;
  hasTreasuryAccess?: boolean;
}) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);

  const visibleItems = useMemo(() => {
    const canAdmin = isClanAdmin(userRole || undefined);
    const canStaff = isClanStaff(userRole || undefined);
    const isOwner = isPlatformOwnerRole(userRole);
    const canTreasury = shouldShowTreasuryNavLink({
      role: userRole ?? null,
      hasTreasuryAccess,
    });
    const q = query.trim().toLowerCase();
    return COMMAND_ITEMS.filter((item) => {
      if (item.platformOwnerOnly && !isOwner) return false;
      if (item.treasuryAccess && !canTreasury) return false;
      if (item.adminOnly && !canAdmin) return false;
      if (item.staffOnly && !canStaff) return false;
      if (item.traderOnly && !isApprovedTrader && !isOwner) return false;
      if (!q) return true;
      return (
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.keywords.includes(q) ||
        item.section.toLowerCase().includes(q)
      );
    });
  }, [query, userRole, isApprovedTrader, hasTreasuryAccess]);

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
    <div
      data-surface="dark"
      role="dialog"
      aria-modal="true"
      aria-label="Search TRC"
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 backdrop-blur-md p-3 sm:pt-20"
    >
      <div className="fixed inset-0" onClick={onClose} aria-hidden="true" />
      <div className="trc-fade-in relative z-10 w-full max-w-2xl rounded-3xl border border-white/15 bg-[#121417] text-[#F4F6F8] overflow-hidden shadow-2xl">
        <div className="flex items-center gap-3 border-b border-white/10 px-4 py-3.5">
          <Search className="h-4 w-4 text-[#FF4D2E] shrink-0" />
          <input
            type="text"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search TRC — Live, Box Games, Wallet, Raffle, Help..."
            className="flex-1 rounded-md bg-transparent px-1 text-sm text-white placeholder:text-zinc-400 focus-visible:outline-2 focus-visible:outline-[#2CEAA3]"
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="inline-flex h-10 w-10 items-center justify-center rounded-lg text-zinc-400 hover:bg-white/10 hover:text-white cursor-pointer"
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
              const prevSection = idx > 0 ? visibleItems[idx - 1].section : null;
              const showSectionHeader = item.section !== prevSection;
              return (
                <div key={item.href}>
                  {showSectionHeader ? (
                    <div className="px-3 pt-2.5 pb-1 text-[10px] font-black uppercase tracking-widest text-zinc-400">
                      {item.section}
                    </div>
                  ) : null}
                  <button
                    type="button"
                    onMouseEnter={() => setActiveIndex(idx)}
                    onClick={() => {
                      router.push(item.href);
                      onClose();
                    }}
                    className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-left transition cursor-pointer ${
                      selected
                        ? "bg-white/12 border border-white/25"
                        : "border border-transparent hover:bg-white/5"
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/5 border border-white/10 text-[#2CEAA3]">
                        <Icon className="h-4 w-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="text-xs sm:text-sm font-extrabold text-white truncate">
                            {item.title}
                          </span>
                          <span
                            className={`hidden sm:inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold ${SECTION_BADGE_STYLE[item.section]}`}
                          >
                            {item.section}
                          </span>
                        </div>
                        <div className="text-[11px] text-zinc-400 truncate">
                          {item.subtitle}
                        </div>
                      </div>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 text-zinc-400 shrink-0" />
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="flex items-center justify-between border-t border-white/10 px-4 py-2 text-[11px] text-zinc-400">
          <span>↑↓ Navigate · Enter Open · Esc Close</span>
          <span className="font-mono text-[#2CEAA3]">Ctrl / ⌘ + K</span>
        </div>
      </div>
    </div>
  );
}
