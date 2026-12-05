"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function TraderApplyPage() {
  const [form, setForm] = useState({
    legal_name: "",
    username: "",
    nationality: "",
    country_of_operation: "",
    address_text: "",
    trading_experience: "",
    contact_email: "",
    contact_phone: "",
  });
  const [msg, setMsg] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const supabase = createClient();
    const { error } = await supabase.rpc("trc_trader_submit_application", {
      p_payload: {
        legal_name: form.legal_name,
        username: form.username,
        nationality: form.nationality,
        country_of_operation: form.country_of_operation,
        address_text: form.address_text,
        trading_experience: form.trading_experience,
        contact_json: {
          email: form.contact_email,
          phone: form.contact_phone,
        },
        payment_methods: ["bank_transfer"],
        settlement_json: {},
      },
    });
    setMsg(error ? error.message : "Application submitted for manual review.");
  }

  return (
    <div className="mx-auto max-w-xl px-4 py-10">
      <h1 className="font-serif text-3xl text-zinc-50">Become a TRC Coin trader</h1>
      <p className="mt-2 text-sm text-zinc-400">
        Identity review is manual. Only approved traders can buy wholesale from treasury or
        publish marketplace offers.
      </p>
      <form onSubmit={submit} className="mt-8 space-y-3">
        {(
          [
            ["legal_name", "Legal name"],
            ["username", "Username"],
            ["nationality", "Nationality"],
            ["country_of_operation", "Country of operation"],
            ["address_text", "Address"],
            ["trading_experience", "Trading experience"],
            ["contact_email", "Contact email"],
            ["contact_phone", "Contact phone"],
          ] as const
        ).map(([key, label]) => (
          <label key={key} className="block text-xs text-zinc-400">
            {label}
            <input
              required={key !== "address_text" && key !== "trading_experience"}
              className="mt-1 w-full border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
              value={form[key]}
              onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
            />
          </label>
        ))}
        <button type="submit" className="bg-amber-500 px-4 py-2 text-sm text-zinc-950">
          Submit application
        </button>
      </form>
      {msg && <p className="mt-4 text-sm text-amber-200">{msg}</p>}
    </div>
  );
}
