"use client";

import Link from "next/link";
import { type ReactNode } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Coins,
  Lock,
  ShieldCheck,
  Star,
} from "lucide-react";
import {
  RestrictionSeverity,
  RoomMaturityLevel,
  RoomRecruitmentStatus,
  VerificationSource,
  type AjoRestriction,
  type UserVerificationReference,
} from "@/lib/ajo/types";

export function AjoCard({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-2xl border border-[#1E293B] bg-[#0E1729]/95 p-4 sm:p-5 text-slate-100 shadow-[0_12px_32px_-16px_rgba(0,0,0,0.75)] ${className}`}
    >
      {children}
    </div>
  );
}

export function GoldButton({
  children,
  onClick,
  disabled,
  type = "button",
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F5D061] px-4 py-2 text-xs sm:text-sm font-black text-[#070D19] shadow-sm transition hover:brightness-105 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${className}`}
    >
      {children}
    </button>
  );
}

export function NavyButton({
  children,
  onClick,
  disabled,
  type = "button",
  className = "",
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  type?: "button" | "submit";
  className?: string;
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      className={`inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[#334155] bg-[#132038] px-3.5 py-2 text-xs sm:text-sm font-bold text-slate-100 transition hover:border-[#D4AF37]/60 hover:bg-[#192A48] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer ${className}`}
    >
      {children}
    </button>
  );
}

export function MaturityBadge({ level }: { level: RoomMaturityLevel }) {
  const styles: Record<RoomMaturityLevel, string> = {
    [RoomMaturityLevel.NEW]: "border-slate-500/40 bg-slate-800/70 text-slate-200",
    [RoomMaturityLevel.ESTABLISHED]: "border-sky-400/40 bg-sky-950/60 text-sky-200",
    [RoomMaturityLevel.PROVEN]: "border-emerald-400/40 bg-emerald-950/60 text-emerald-200",
    [RoomMaturityLevel.TRUSTED]: "border-[#D4AF37]/50 bg-[#D4AF37]/15 text-[#F5D061]",
    [RoomMaturityLevel.LONGSTANDING]:
      "border-[#D4AF37] bg-gradient-to-r from-[#D4AF37]/25 to-[#F5D061]/20 text-[#F5D061]",
  };
  const labels: Record<RoomMaturityLevel, string> = {
    [RoomMaturityLevel.NEW]: "New Room · 0 Cycles",
    [RoomMaturityLevel.ESTABLISHED]: "Established · 1–2 Cycles",
    [RoomMaturityLevel.PROVEN]: "Proven · 3 Cycles",
    [RoomMaturityLevel.TRUSTED]: "Trusted · 4–5 Cycles",
    [RoomMaturityLevel.LONGSTANDING]: "Longstanding · 6+ Cycles",
  };
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${styles[level]}`}
    >
      {labels[level]}
    </span>
  );
}

export function RoomStatusPill({ status }: { status: RoomRecruitmentStatus }) {
  const map: Record<RoomRecruitmentStatus, { label: string; cls: string }> = {
    [RoomRecruitmentStatus.RECRUITING]: {
      label: "Open Recruiting",
      cls: "border-emerald-400/40 bg-emerald-500/15 text-emerald-300",
    },
    [RoomRecruitmentStatus.LOCKED_ACTIVE]: {
      label: "Locked Active",
      cls: "border-[#D4AF37]/45 bg-[#D4AF37]/15 text-[#F5D061]",
    },
    [RoomRecruitmentStatus.COMPLETED_RENEWAL]: {
      label: "Completed · Renewal Open",
      cls: "border-sky-400/40 bg-sky-500/15 text-sky-300",
    },
    [RoomRecruitmentStatus.RESTRUCTURING]: {
      label: "Paused · Ops Intervention",
      cls: "border-rose-400/45 bg-rose-500/15 text-rose-300",
    },
    [RoomRecruitmentStatus.CANCELLED]: {
      label: "Archived",
      cls: "border-slate-500/40 bg-slate-800 text-slate-300",
    },
  };
  const info = map[status];
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${info.cls}`}
    >
      <Lock className="h-3 w-3" /> {info.label}
    </span>
  );
}

export function GreenStarsPill({ stars }: { stars: number }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-extrabold text-emerald-300">
      <Star className="h-3 w-3 fill-emerald-300 text-emerald-300" />
      {stars} Green Ajo Star{stars === 1 ? "" : "s"}
    </span>
  );
}

export function AjoVerificationPill({
  verification,
}: {
  verification: Omit<UserVerificationReference, "opaqueProviderRef">;
}) {
  if (verification.verified) {
    const label =
      verification.source === VerificationSource.TRC_DATING
        ? "Verified · Reused from TRC Dating"
        : verification.source === VerificationSource.TRC_ADMIN
          ? "Verified · Reused from TRC Admin"
          : "Verified · Didit Liveness";
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-300">
        <ShieldCheck className="h-3.5 w-3.5" /> {label}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-200">
      <AlertTriangle className="h-3.5 w-3.5" />{" "}
      {verification.status === "PENDING"
        ? "Verification In Review"
        : "Verification Required"}
    </span>
  );
}

export function RestrictionPill({
  restriction,
}: {
  restriction: AjoRestriction;
}) {
  const isRed = restriction.severity === RestrictionSeverity.RED;
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-extrabold ${
        isRed
          ? "border-rose-400/50 bg-rose-500/20 text-rose-200"
          : "border-amber-400/50 bg-amber-500/15 text-amber-200"
      }`}
    >
      <AlertTriangle className="h-3 w-3" />
      {isRed ? "Red Default Marker" : "Yellow Ceiling Marker"}
    </span>
  );
}

export function LiveFinancialsNotice({
  liveFinancialsEnabled,
}: {
  liveFinancialsEnabled: boolean;
}) {
  if (liveFinancialsEnabled) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-950/30 px-4 py-2.5 text-xs text-emerald-200">
        <span className="inline-flex items-center gap-2 font-bold">
          <CheckCircle2 className="h-4 w-4 text-emerald-300 shrink-0" />
          Connected live to your authoritative TRC Ordinary wallet (3% flat TRC service fee on payout pools).
        </span>
        <div className="flex items-center gap-3">
          <Link
            href="/wallet"
            className="font-extrabold text-[#F5D061] underline underline-offset-2 hover:text-white"
          >
            TRC Wallet
          </Link>
          <Link
            href="/marketplace/buy"
            className="font-extrabold text-emerald-300 underline underline-offset-2 hover:text-white"
          >
            P2P Buy Coins
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D4AF37]/45 bg-[#D4AF37]/10 px-4 py-3 text-xs text-[#F5D061]">
      <span className="inline-flex items-center gap-2 font-semibold">
        <Coins className="h-4 w-4 shrink-0" />
        Preview & Readiness Mode: Live TRC Coin seat debits, scheduled collections, rescue settlements, and payout disbursements are disabled (`TRC_AJO_REAL_VALUE=0`) pending final financial & compliance approval.
      </span>
      <Link
        href="/wallet"
        className="rounded-lg border border-[#D4AF37]/50 px-2.5 py-1 font-extrabold text-[#F5D061] hover:bg-[#D4AF37]/20"
      >
        Open TRC Wallet
      </Link>
    </div>
  );
}
