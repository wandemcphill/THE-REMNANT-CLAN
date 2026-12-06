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
    document_url: "",
  });
  const [uploading, setUploading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function uploadKyc(file: File) {
    setUploading(true);
    setMsg(null);
    try {
      // Private bucket only — never Cloudinary/R2 for identity documents.
      const fd = new FormData();
      fd.append("file", file);
      fd.append("docType", "identity");
      const up = await fetch("/api/finance/kyc/upload", {
        method: "POST",
        body: fd,
      });
      const upJson = await up.json();
      if (!up.ok) {
        setMsg(upJson.error || "KYC upload failed");
        return;
      }
      setForm((prev) => ({
        ...prev,
        document_url: `private:${upJson.documentId as string}`,
      }));
      setMsg("KYC document stored in private review vault.");
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
    }
  }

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
          // Private document ids only — never a public CDN URL.
          kyc_document_ref: form.document_url.trim() || null,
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

        <label className="block text-xs text-zinc-400">
          KYC document (jpeg/png/webp/pdf)
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="mt-1 block w-full text-sm text-zinc-300"
            disabled={uploading}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void uploadKyc(file);
            }}
          />
        </label>
        <label className="block text-xs text-zinc-400">
          Or paste document URL
          <input
            type="url"
            className="mt-1 w-full border border-zinc-700 bg-zinc-950 px-3 py-2 text-sm text-zinc-100"
            placeholder="https://"
            value={form.document_url}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, document_url: e.target.value }))
            }
          />
        </label>

        <button
          type="submit"
          disabled={uploading}
          className="bg-amber-500 px-4 py-2 text-sm text-zinc-950 disabled:opacity-50"
        >
          Submit application
        </button>
      </form>
      {msg && <p className="mt-4 text-sm text-amber-200">{msg}</p>}
    </div>
  );
}
