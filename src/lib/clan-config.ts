import type { ClanRole } from "@/types/database";

export const CLAN_CONFIG = {
  name: "The Remnant Clan",
  shortCode: "TRC",
  tagline: "Official Digital Headquarters · Mumcy Imisi Community",
  founderName: "Mumcy Imisi",
  founderHandle: process.env.NEXT_PUBLIC_CLAN_FOUNDER_HANDLE || "@mumcyimisiioluwa",
  founderTikTokUrl:
    process.env.NEXT_PUBLIC_CLAN_TIKTOK_URL || "https://www.tiktok.com/@mumcyimisiioluwa",
  authInternalDomain: "members.theremnantclan.local",
} as const;

export function usernameToInternalAuthEmail(username: string): string {
  const clean = username
    .trim()
    .toLowerCase()
    .replace(/^@/, "")
    .replace(/[^a-z0-9_.-]/g, "");
  return `${clean}@${CLAN_CONFIG.authInternalDomain}`;
}

export const ROLE_META: Record<
  ClanRole,
  {
    label: string;
    shortBadge: string;
    sealTheme: {
      primary: string;
      secondary: string;
      ringBg: string;
      title: string;
    };
    badgeClass: string;
  }
> = {
  mumcy_imisi: {
    label: "Founder · Mumcy Imisi",
    shortBadge: "FOUNDER",
    sealTheme: {
      primary: "#F5C96A",
      secondary: "#C81E3E",
      ringBg: "#16090E",
      title: "SOVEREIGN FOUNDER SEAL",
    },
    badgeClass:
      "bg-gradient-to-r from-amber-500/25 via-yellow-400/20 to-rose-600/25 text-amber-300 border-amber-400/50",
  },
  chief_moderator: {
    label: "Chief Moderator",
    shortBadge: "CHIEF MOD",
    sealTheme: {
      primary: "#E5E7EB",
      secondary: "#E11D48",
      ringBg: "#140A10",
      title: "CHIEF MODERATOR SEAL",
    },
    badgeClass: "bg-rose-500/20 text-rose-200 border-rose-400/40",
  },
  moderator: {
    label: "Clan Moderator",
    shortBadge: "MODERATOR",
    sealTheme: {
      primary: "#34D399",
      secondary: "#E6B953",
      ringBg: "#071712",
      title: "OFFICIAL MODERATOR SEAL",
    },
    badgeClass: "bg-emerald-500/20 text-emerald-200 border-emerald-400/40",
  },
  gifter: {
    label: "Official Clan Gifter",
    shortBadge: "GIFTER",
    sealTheme: {
      primary: "#F4C45B",
      secondary: "#38BDF8",
      ringBg: "#0B111E",
      title: "DIAMOND GIFTER SEAL",
    },
    badgeClass: "bg-amber-500/20 text-amber-200 border-amber-400/40",
  },
  partner: {
    label: "Official Partner & Sponsor",
    shortBadge: "PARTNER",
    sealTheme: {
      primary: "#FBBF24",
      secondary: "#A855F7",
      ringBg: "#120B1D",
      title: "VERIFIED PARTNER SEAL",
    },
    badgeClass: "bg-sky-500/20 text-sky-200 border-sky-400/40",
  },
  affiliate: {
    label: "Affiliate Community Host",
    shortBadge: "AFFILIATE",
    sealTheme: {
      primary: "#60A5FA",
      secondary: "#F5C96A",
      ringBg: "#091224",
      title: "AFFILIATE CREATOR SEAL",
    },
    badgeClass: "bg-indigo-500/20 text-indigo-200 border-indigo-400/40",
  },
  member: {
    label: "Clan Member",
    shortBadge: "MEMBER",
    sealTheme: {
      primary: "#D4AF37",
      secondary: "#71717A",
      ringBg: "#0D0D12",
      title: "REMNANT CLAN CITIZEN",
    },
    badgeClass: "bg-zinc-800 text-zinc-300 border-zinc-700",
  },
};

export function canPublishControlledPosts(role?: ClanRole | null): boolean {
  return Boolean(
    role &&
      ["mumcy_imisi", "chief_moderator", "moderator", "gifter", "partner"].includes(role)
  );
}

export function canDirectMessageFounder(role?: ClanRole | null): boolean {
  return Boolean(
    role &&
      [
        "mumcy_imisi",
        "chief_moderator",
        "moderator",
        "gifter",
        "partner",
        "affiliate",
      ].includes(role)
  );
}

export function isClanAdmin(role?: ClanRole | null): boolean {
  return role === "mumcy_imisi" || role === "chief_moderator";
}

export function isClanStaff(role?: ClanRole | null): boolean {
  return (
    role === "mumcy_imisi" || role === "chief_moderator" || role === "moderator"
  );
}

export function canUseTransferableSeal(
  role?: ClanRole | null,
  isSubscriber?: boolean
): boolean {
  if (!role) return false;
  if (role !== "member") return true;
  return Boolean(isSubscriber);
}

export const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
