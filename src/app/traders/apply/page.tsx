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
      const signRes = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename: file.name,
          contentType: file.type || "image/jpeg",
          purpose: "trader_kyc",
          byteSize: file.size,
        }),
      });
      const signed = await signRes.json();
      if (!signRes.ok) {
        setMsg(signed.error || "Upload sign failed");
        return;
      }

      if (signed.provider === "cloudinary") {
        const fd = new FormData();
        fd.append("file", file);
        fd.append("api_key", signed.apiKey);
        fd.append("timestamp", String(signed.timestamp));
        fd.append("signature", signed.signature);
        fd.append("folder", signed.folder);
        fd.append("public_id", signed.publicId);
        const up = await fetch(signed.uploadUrl as string, {
          method: "POST",
          body: fd,
        });
        const upJson = await up.json();
        if (!up.ok || !upJson.secure_url) {
          setMsg(upJson.error?.message || "Document upload failed");
          return;
        }
        setForm((prev) => ({ ...prev, document_url: upJson.secure_url as string }));
        setMsg("KYC document uploaded.");
        return;
      }

      if (signed.provider === "r2" && signed.signedUploadUrl) {
        const put = await fetch(signed.signedUploadUrl as string, {
          method: "PUT",
          headers: { "Content-Type": file.type || "image/jpeg" },
          body: file,
        });
        if (!put.ok) {
          setMsg("Document upload failed");
          return;
        }
        setForm((prev) => ({
          ...prev,
          document_url: (signed.publicUrl as string) || "",
        }));
        setMsg("KYC document uploaded.");
        return;
      }

      setMsg("Upload provider unavailable — paste a document URL instead.");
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
          document_url: form.document_url.trim() || null,
        },
        payment_methods: ["bank_transfer"],
        settlement_json: {},
        document_url: form.document_url.trim() || null,
        kyc_documents: form.document_url.trim()
          ? [{ url: form.document_url.trim(), purpose: "trader_kyc" }]
          : [],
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
          KYC document (image)
          <input
            type="file"
            accept="image/*"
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
