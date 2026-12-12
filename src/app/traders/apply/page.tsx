"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";
import { createClient } from "@/lib/supabase/client";

const PAYMENT_RAIL_OPTIONS = [
  { id: "bank_transfer", label: "Bank Transfer" },
  { id: "opay", label: "OPay" },
  { id: "palmpay", label: "PalmPay" },
  { id: "moniepoint", label: "Moniepoint" },
  { id: "usdt", label: "USDT" },
] as const;

export default function TraderApplyPage() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [signedIn, setSignedIn] = useState(false);
  const [existingStatus, setExistingStatus] = useState<{
    status: string;
    rejection_reason: string | null;
  } | null>(null);
  const [form, setForm] = useState({
    legal_name: "",
    username: "",
    nationality: "",
    country_of_operation: "",
    address_text: "",
    trading_experience: "",
    contact_email: "",
    contact_phone: "",
    bank_name: "",
    account_number: "",
    account_name: "",
    document_url: "",
  });
  const [paymentMethods, setPaymentMethods] = useState<string[]>([
    "bank_transfer",
  ]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [msgTone, setMsgTone] = useState<"success" | "error" | "info">("info");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const supabase = createClient();
        const {
          data: { user },
        } = await supabase.auth.getUser();
        if (cancelled) return;
        if (!user) {
          setSignedIn(false);
          return;
        }
        setSignedIn(true);
        const [{ data: profile }, { data: existing }] = await Promise.all([
          supabase
            .from("profiles")
            .select("username, display_name, country")
            .eq("id", user.id)
            .maybeSingle(),
          supabase
            .from("trc_trader_profiles")
            .select("status, rejection_reason, legal_name, username, nationality, country_of_operation, address, trading_experience")
            .eq("user_id", user.id)
            .maybeSingle(),
        ]);
        if (cancelled) return;
        if (profile) {
          setForm((prev) => ({
            ...prev,
            username: prev.username || (profile.username as string) || "",
            legal_name: prev.legal_name || (profile.display_name as string) || "",
            country_of_operation:
              prev.country_of_operation || (profile.country as string) || "",
          }));
        }
        if (existing) {
          setExistingStatus({
            status: String(existing.status),
            rejection_reason: (existing.rejection_reason as string | null) ?? null,
          });
          setForm((prev) => ({
            ...prev,
            legal_name: (existing.legal_name as string) || prev.legal_name,
            username: (existing.username as string) || prev.username,
            nationality: (existing.nationality as string) || prev.nationality,
            country_of_operation:
              (existing.country_of_operation as string) || prev.country_of_operation,
            address_text: (existing.address as string) || prev.address_text,
            trading_experience:
              (existing.trading_experience as string) || prev.trading_experience,
          }));
        }
      } finally {
        if (!cancelled) setCheckingAuth(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  function toggleMethod(methodId: string) {
    setPaymentMethods((prev) =>
      prev.includes(methodId)
        ? prev.length > 1
          ? prev.filter((m) => m !== methodId)
          : prev
        : [...prev, methodId]
    );
  }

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
      const upJson = await up.json().catch(() => ({}));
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
    if (submitting || uploading) return;
    setSubmitting(true);
    setMsg(null);
    try {
      const supabase = createClient();
      const { error } = await supabase.rpc("trc_trader_submit_application", {
        p_payload: {
          legal_name: form.legal_name.trim(),
          username: form.username.trim(),
          nationality: form.nationality.trim(),
          country_of_operation: form.country_of_operation.trim(),
          address_text: form.address_text.trim(),
          trading_experience: form.trading_experience.trim(),
          contact_json: {
            email: form.contact_email.trim(),
            phone: form.contact_phone.trim(),
            // Private document ids only — never a public CDN URL.
            kyc_document_ref: form.document_url.trim() || null,
          },
          payment_methods: paymentMethods,
          settlement_json: {
            bank_name: form.bank_name.trim() || null,
            account_number: form.account_number.trim() || null,
            account_name: form.account_name.trim() || null,
          },
        },
      });
      if (error) {
        setMsgTone("error");
        setMsg(error.message);
        return;
      }
      setExistingStatus({ status: "submitted", rejection_reason: null });
      setMsgTone("success");
      setMsg("Application submitted for manual review.");
    } catch (err) {
      setMsgTone("error");
      setMsg(
        err instanceof Error ? err.message : "Could not submit application."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <PageFrame width="auth">
      <PageHeader
        eyebrow="Trader desk"
        title="Become a TRC Coin trader"
        description="Identity review is manual. Only approved traders can buy wholesale from treasury or publish marketplace offers."
      />
      {checkingAuth ? (
        <LoadingSkeleton rows={5} />
      ) : !signedIn ? (
        <StatusBanner
          tone="info"
          title="Sign in required"
          message="Sign in to your TRC member account before submitting a verified trader application."
          action={
            <Link
              href="/auth?mode=login&next=/traders/apply"
              className="trc-btn-primary inline-flex items-center rounded-xl px-4 py-2 text-xs"
            >
              Sign in to apply
            </Link>
          }
        />
      ) : (
        <div className="space-y-4">
          {existingStatus ? (
            <StatusBanner
              tone={
                existingStatus.status === "approved"
                  ? "success"
                  : existingStatus.status === "rejected" ||
                      existingStatus.status === "suspended" ||
                      existingStatus.status === "frozen"
                    ? "error"
                    : "info"
              }
              title={`Current application status: ${existingStatus.status.replace("_", " ")}`}
              message={
                existingStatus.status === "approved"
                  ? "Your trader account is approved and active."
                  : existingStatus.rejection_reason
                    ? `Staff note: ${existingStatus.rejection_reason}`
                    : "Your application is on file with TRC finance reviewers. You can update details or upload KYC below if requested."
              }
              action={
                existingStatus.status === "approved" ? (
                  <Link
                    href="/trader/dashboard"
                    className="trc-btn-primary inline-flex items-center rounded-xl px-4 py-2 text-xs"
                  >
                    Open Trader Desk
                  </Link>
                ) : null
              }
            />
          ) : null}

          {msg ? <StatusBanner tone={msgTone} message={msg} /> : null}

          <form
            onSubmit={submit}
            className="trc-card space-y-4 rounded-3xl p-5 sm:p-6"
          >
            <p className="text-sm text-[var(--trc-ink-soft)]">
              Complete legal identity, operating country, settlement details, and KYC. Staff review before desk access.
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
                  className={`block text-xs font-medium text-[var(--trc-ink-soft)] ${
                    key === "address_text" || key === "trading_experience"
                      ? "sm:col-span-2"
                      : ""
                  }`}
                >
                  {label}
                  <input
                    required={
                      key !== "address_text" && key !== "trading_experience"
                    }
                    className="trc-field mt-1 min-h-11"
                    value={form[key]}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, [key]: e.target.value }))
                    }
                  />
                </label>
              ))}
            </div>

            <div className="space-y-2 border-t border-[var(--trc-border)] pt-4">
              <p className="text-xs font-bold text-[var(--trc-ink)]">
                Accepted Payment Methods
              </p>
              <div className="flex flex-wrap gap-2">
                {PAYMENT_RAIL_OPTIONS.map((opt) => {
                  const selected = paymentMethods.includes(opt.id);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => toggleMethod(opt.id)}
                      className={`rounded-xl px-3 py-1.5 text-xs font-bold cursor-pointer transition ${
                        selected
                          ? "bg-[var(--trc-blue)] text-[var(--trc-blue-ink)]"
                          : "trc-btn-quiet"
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
              <div className="grid gap-3 pt-2 sm:grid-cols-3">
                <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
                  Settlement Bank Name
                  <input
                    required
                    className="trc-field mt-1 min-h-11"
                    placeholder="e.g. GTBank / OPay"
                    value={form.bank_name}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, bank_name: e.target.value }))
                    }
                  />
                </label>
                <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
                  Account Number
                  <input
                    required
                    inputMode="numeric"
                    className="trc-field mt-1 min-h-11"
                    placeholder="10-digit account"
                    value={form.account_number}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        account_number: e.target.value,
                      }))
                    }
                  />
                </label>
                <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
                  Account Name
                  <input
                    required
                    className="trc-field mt-1 min-h-11"
                    placeholder="Exact bank account name"
                    value={form.account_name}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        account_name: e.target.value,
                      }))
                    }
                  />
                </label>
              </div>
            </div>

            <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
              KYC document (jpeg/png/webp/pdf — submit application first if you do not have a trader profile yet)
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
            <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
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
              disabled={uploading || submitting}
              className="trc-gold-btn inline-flex w-full items-center justify-center rounded-xl px-4 text-sm disabled:opacity-50 sm:w-auto cursor-pointer"
            >
              {uploading
                ? "Uploading…"
                : submitting
                  ? "Submitting…"
                  : "Submit application"}
            </button>
          </form>
        </div>
      )}
    </PageFrame>
  );
}
