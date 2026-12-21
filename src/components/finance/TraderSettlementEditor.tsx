"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { StatusBanner } from "@/components/ui/StatePrimitives";
import { BankOrWalletSelect, CitySelect } from "@/components/ui/LocationPickers";
import { COUNTRY_PAYMENT_RAILS } from "@/lib/geography";
import { normalizeWhatsAppNumber } from "@/lib/finance/p2p-party";

export function TraderSettlementEditor({
  countryOfOperation,
  initialSettlement,
  initialPaymentMethods,
}: {
  countryOfOperation: string;
  initialSettlement: Record<string, unknown>;
  initialPaymentMethods: string[];
}) {
  const router = useRouter();
  const [bankName, setBankName] = useState(
    typeof initialSettlement.bank_name === "string"
      ? initialSettlement.bank_name
      : ""
  );
  const [accountNumber, setAccountNumber] = useState(
    typeof initialSettlement.account_number === "string"
      ? initialSettlement.account_number
      : ""
  );
  const [accountName, setAccountName] = useState(
    typeof initialSettlement.account_name === "string"
      ? initialSettlement.account_name
      : ""
  );
  const [walletTag, setWalletTag] = useState(
    typeof initialSettlement.wallet_tag === "string"
      ? initialSettlement.wallet_tag
      : ""
  );
  const [whatsappNumber, setWhatsappNumber] = useState(
    typeof initialSettlement.whatsapp_number === "string" ? initialSettlement.whatsapp_number : ""
  );
  const [tiktokHandle, setTiktokHandle] = useState(
    typeof initialSettlement.tiktok_handle === "string"
      ? initialSettlement.tiktok_handle
      : ""
  );
  const [city, setCity] = useState(
    typeof initialSettlement.city === "string" ? initialSettlement.city : ""
  );
  const [instructions, setInstructions] = useState(
    typeof initialSettlement.instructions === "string"
      ? initialSettlement.instructions
      : ""
  );
  const [methods, setMethods] = useState<string[]>(
    initialPaymentMethods.length > 0 ? initialPaymentMethods : ["Bank transfer"]
  );
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<{
    tone: "success" | "error";
    message: string;
  } | null>(null);

  function toggleMethod(rail: string) {
    setMethods((prev) =>
      prev.includes(rail)
        ? prev.length > 1
          ? prev.filter((item) => item !== rail)
          : prev
        : [...prev, rail]
    );
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!normalizeWhatsAppNumber(whatsappNumber)) {
      setNotice({ tone: "error", message: "Enter a valid WhatsApp number with +country code, 00 prefix, or Nigerian 080… format before saving." });
      return;
    }
    setSaving(true);
    setNotice(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_update_trader_settlement", {
        p_settlement: {
          bank_name: bankName.trim() || null,
          account_number: accountNumber.trim() || null,
          account_name: accountName.trim() || null,
          wallet_tag: walletTag.trim() || null,
          tiktok_handle: tiktokHandle.trim() || null,
          whatsapp_number: normalizeWhatsAppNumber(whatsappNumber) ? "+" + normalizeWhatsAppNumber(whatsappNumber) : null,
          city: city.trim() || null,
          instructions: instructions.trim() || null,
        },
        p_payment_methods: methods,
      });
      if (error) {
        setNotice({ tone: "error", message: error.message });
        return;
      }
      setNotice({
        tone: "success",
        message: "Settlement details, WhatsApp contact and TikTok delivery handle updated.",
      });
      router.refresh();
    } catch (err) {
      setNotice({
        tone: "error",
        message: err instanceof Error ? err.message : "Could not save settlement details.",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="space-y-4">
      {notice ? <StatusBanner tone={notice.tone} message={notice.message} /> : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
          Settlement Bank / Wallet
          <div className="mt-1">
            <BankOrWalletSelect
              value={bankName}
              onChange={setBankName}
              className="trc-field min-h-11"
              ariaLabel="Settlement Bank or Wallet"
            />
          </div>
        </label>
        <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
          Account Number / IBAN
          <input
            className="mt-1 trc-field min-h-11"
            value={accountNumber}
            onChange={(e) => setAccountNumber(e.target.value)}
            placeholder="0123456789"
          />
        </label>
        <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
          Account Name
          <input
            className="mt-1 trc-field min-h-11"
            value={accountName}
            onChange={(e) => setAccountName(e.target.value)}
            placeholder="Registered account name"
          />
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
          WhatsApp Number (+country code, 00 prefix, or Nigerian 080… format) *
          <input className="mt-1 trc-field min-h-11" type="tel" inputMode="tel" autoComplete="tel" value={whatsappNumber} onChange={(e) => setWhatsappNumber(e.target.value)} placeholder="+2348012345678" required />
        </label>
        <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
          TikTok @Handle (for TikTok Coin orders)
          <input
            className="mt-1 trc-field min-h-11"
            value={tiktokHandle}
            onChange={(e) => setTiktokHandle(e.target.value)}
            placeholder="@yourtiktokhandle"
          />
        </label>
        <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
          Digital Wallet / Tag (Zelle, Wise, USDT)
          <input
            className="mt-1 trc-field min-h-11"
            value={walletTag}
            onChange={(e) => setWalletTag(e.target.value)}
            placeholder="Optional wallet tag / handle"
          />
        </label>
        <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
          Operating City ({countryOfOperation || "Nigeria"})
          <div className="mt-1">
            <CitySelect
              country={countryOfOperation || "Nigeria"}
              value={city}
              onChange={setCity}
              className="trc-field min-h-11"
              ariaLabel="Operating City"
            />
          </div>
        </label>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-[var(--trc-ink-soft)]">
          Accepted Payment Methods
        </p>
        <div className="flex flex-wrap gap-2">
          {COUNTRY_PAYMENT_RAILS.map((rail) => {
            const active = methods.includes(rail);
            return (
              <button
                key={rail}
                type="button"
                onClick={() => toggleMethod(rail)}
                className={`rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer transition ${
                  active
                    ? "bg-[var(--trc-blue)] text-[var(--trc-blue-ink)]"
                    : "trc-btn-quiet"
                }`}
              >
                {rail}
              </button>
            );
          })}
        </div>
      </div>

      <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
        Customer Payment Instructions (shown inside open orders)
        <textarea
          rows={2}
          className="mt-1 trc-field"
          value={instructions}
          onChange={(e) => setInstructions(e.target.value)}
          placeholder="Optional payment memo or transfer verification instructions"
        />
      </label>

      <p className="text-[11px] text-[var(--trc-ink-muted)]">Your WhatsApp number is shared only with the counterparty after an order is opened. It is not shown on your public trader card.</p>

      <button
        type="submit"
        disabled={saving}
        className="trc-gold-btn rounded-xl px-5 py-2.5 text-xs font-bold cursor-pointer disabled:opacity-50"
      >
        {saving ? "Saving…" : "Save settlement & WhatsApp"}
      </button>
    </form>
  );
}
