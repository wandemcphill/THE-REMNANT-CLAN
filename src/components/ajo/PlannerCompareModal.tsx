"use client";

import { useState } from "react";
import { Calculator, X } from "lucide-react";
import { calculatePoolBreakdown } from "@/lib/ajo/financial";
import { AjoCard, NavyButton } from "./DesignSystem";
import { formatTrcAmount } from "./api";

export function PlannerCompareModal({ onClose }: { onClose: () => void }) {
  const [amountA, setAmountA] = useState(5000);
  const [membersA, setMembersA] = useState(5);
  const [amountB, setAmountB] = useState(15000);
  const [membersB, setMembersB] = useState(8);

  const planA = calculatePoolBreakdown(
    Math.max(100, Math.round(amountA || 100)),
    Math.max(3, Math.min(24, Math.round(membersA || 3)))
  );
  const planB = calculatePoolBreakdown(
    Math.max(100, Math.round(amountB || 100)),
    Math.max(3, Math.min(24, Math.round(membersB || 3)))
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Ajo Planner and Comparison"
      onClick={onClose}
    >
      <AjoCard className="w-full max-w-2xl space-y-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Calculator className="h-5 w-5 text-[#D4AF37]" />
            <h3 className="text-lg font-extrabold text-white">
              TRC Ajo Pool & Fee Planner
            </h3>
          </div>
          <NavyButton onClick={onClose} className="!min-h-8 !px-2">
            <X className="h-4 w-4" />
          </NavyButton>
        </div>

        <p className="text-xs text-slate-300">
          Compare two room structures in real TRC Coin units. The TRC service fee
          is fixed at 3% of each gross payout pool.
        </p>

        <div className="grid gap-4 sm:grid-cols-2">
          {[
            {
              title: "Option A",
              amount: amountA,
              setAmount: setAmountA,
              members: membersA,
              setMembers: setMembersA,
              plan: planA,
            },
            {
              title: "Option B",
              amount: amountB,
              setAmount: setAmountB,
              members: membersB,
              setMembers: setMembersB,
              plan: planB,
            },
          ].map((opt) => (
            <div
              key={opt.title}
              className="rounded-xl border border-slate-700 bg-[#070D19] p-3.5 space-y-3"
            >
              <p className="text-xs font-black uppercase tracking-wider text-[#F5D061]">
                {opt.title}
              </p>
              <label className="block text-xs text-slate-300">
                Contribution (TRC Coin)
                <input
                  type="number"
                  min={100}
                  step={500}
                  value={opt.amount}
                  onChange={(e) => opt.setAmount(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0E1729] px-3 py-2 text-sm font-bold text-white"
                />
              </label>
              <label className="block text-xs text-slate-300">
                Seats (3–24)
                <input
                  type="number"
                  min={3}
                  max={24}
                  value={opt.members}
                  onChange={(e) => opt.setMembers(Number(e.target.value))}
                  className="mt-1 w-full rounded-lg border border-slate-700 bg-[#0E1729] px-3 py-2 text-sm font-bold text-white"
                />
              </label>
              <dl className="space-y-1.5 border-t border-slate-800 pt-2.5 text-xs">
                <div className="flex justify-between">
                  <dt className="text-slate-400">Gross Pool</dt>
                  <dd className="font-bold text-white">
                    {formatTrcAmount(opt.plan.grossPoolCoins)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-400">3% TRC Service Fee</dt>
                  <dd className="font-bold text-amber-300">
                    -{formatTrcAmount(opt.plan.serviceFeeCoins)}
                  </dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-slate-300 font-bold">Net Payout</dt>
                  <dd className="font-black text-emerald-300">
                    {formatTrcAmount(opt.plan.netPayoutCoins)}
                  </dd>
                </div>
              </dl>
            </div>
          ))}
        </div>
      </AjoCard>
    </div>
  );
}
