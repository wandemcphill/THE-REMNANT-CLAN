"use client";

import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { StatusBanner } from "@/components/ui/StatePrimitives";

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
  const [msgTone, setMsgTone] = useState<"success" | "error" | "info">("info");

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
        setMsgTone("error");
        setMsg(upJson.error || "KYC upload failed");
        return;
      }
      setForm((prev) => ({
        ...prev,
        document_url: `private:${upJson.documentId as string}`,
      }));
      setMsgTone("success");
      setMsg("KYC document stored in private review vault.");
    } catch (err) {
      setMsgTone("error");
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
    if (error) {
      setMsgTone("error");
      setMsg(error.message);
      return;
    }
    setMsgTone("success");
    setMsg("Application submitted for manual review.");
  }

  return (
    <PageFrame width="auth">
      <PageHeader
        eyebrow="Trader desk"
        title="Become a TRC Coin trader"
        description="Identity review is manual. Only approved traders can buy wholesale from treasury or publish marketplace offers."
      />
      {msg ? <StatusBanner className="mb-4" tone={msgTone} message={msg} /> : null}
      <form onSubmit={submit} className="trc-card trc-fade-in space-y-4 rounded-3xl p-5 sm:p-6">
        <p className="text-sm text-zinc-400">
          Complete legal identity, operating country, and KYC. Staff review before desk access.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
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
            <label
              key={key}
              className={`block text-xs text-zinc-400 ${
                key === "address_text" || key === "trading_experience" ? "sm:col-span-2" : ""
              }`}
            >
              {label}
              <input
                required={key !== "address_text" && key !== "trading_experience"}
                className="trc-field mt-1 min-h-11"
                value={form[key]}
                onChange={(e) => setForm((prev) => ({ ...prev, [key]: e.target.value }))}
              />
            </label>
          ))}
        </div>

        <label className="block text-xs text-zinc-400">
          KYC document (jpeg/png/webp/pdf)
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="trc-field mt-1 min-h-11"
            disabled={uploading}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void uploadKyc(file);
            }}
          />
        </label>
        <label className="block text-xs text-zinc-400">
          Or paste private document reference
          <input
            className="trc-field mt-1 min-h-11"
            placeholder="private:document-id"
            value={form.document_url}
            onChange={(e) =>
              setForm((prev) => ({ ...prev, document_url: e.target.value }))
            }
          />
        </label>

        <button
          type="submit"
          disabled={uploading}
          className="trc-gold-btn inline-flex w-full items-center justify-center rounded-xl px-4 text-sm disabled:opacity-50 sm:w-auto"
        >
          {uploading ? "Uploading…" : "Submit application"}
        </button>
      </form>
    </PageFrame>
  );
}
