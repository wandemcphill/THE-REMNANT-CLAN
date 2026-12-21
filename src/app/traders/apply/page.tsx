"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { PageFrame, PageHeader } from "@/components/layout/PageChrome";
import { LoadingSkeleton, StatusBanner } from "@/components/ui/StatePrimitives";
import {
  BankOrWalletSelect,
  CitySelect,
  CountrySelect,
  NationalitySelect,
} from "@/components/ui/LocationPickers";
import {
  COUNTRY_PAYMENT_RAILS,
  normalizeCountryLabel,
  normalizeNationalityLabel,
} from "@/lib/geography";
import { createClient } from "@/lib/supabase/client";

const TRADING_EXPERIENCE_OPTIONS = [
  "Under 1 year P2P / FX experience",
  "1–3 years verified P2P / coin trading",
  "3–5 years high-volume merchant",
  "5+ years institutional / OTC desk",
] as const;

const PAYMENT_RAIL_OPTIONS = COUNTRY_PAYMENT_RAILS.map((label) => ({
  id: label.toLowerCase().replace(/[^a-z0-9]+/g, "_"),
  label,
}));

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
    nationality: "Nigerian",
    country_of_operation: "Nigeria",
    city: "",
    address_text: "",
    trading_experience: "",
    contact_email: "",
    contact_phone: "",
    bank_name: "",
    account_number: "",
    account_name: "",
    tiktok_handle: "",
    document_url: "",
  });
  const [paymentMethods, setPaymentMethods] = useState<string[]>([
    "bank_transfer",
  ]);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [msgTone, setMsgTone] = useState<"success" | "error" | "info">("info");
  const [identityVerification, setIdentityVerification] = useState<{
    status: string | null;
    verified: boolean;
    provider?: string | null;
    sourceContext?: string | null;
    decisionReason?: string | null;
  } | null>(null);
  const [identityBusy, setIdentityBusy] = useState(false);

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
        await loadIdentityStatus();
        const [{ data: profile }, { data: existing }] = await Promise.all([
          supabase
            .from("profiles")
            .select("username, display_name, country, city, tiktok_handle")
            .eq("id", user.id)
            .maybeSingle(),
          supabase
            .from("trc_trader_profiles")
            .select("status, rejection_reason, legal_name, username, nationality, country_of_operation, address, trading_experience, settlement_json, contact_json")
            .eq("user_id", user.id)
            .maybeSingle(),
        ]);
        if (cancelled) return;
        if (profile) {
          const normCountry = normalizeCountryLabel(profile.country as string);
          setForm((prev) => ({
            ...prev,
            username: prev.username || (profile.username as string) || "",
            legal_name: prev.legal_name || (profile.display_name as string) || "",
            country_of_operation:
              normCountry !== "Unspecified" ? normCountry : prev.country_of_operation,
            city: (profile.city as string) || prev.city,
            tiktok_handle: (profile.tiktok_handle as string) || prev.tiktok_handle,
          }));
        }
        if (existing) {
          setExistingStatus({
            status: String(existing.status),
            rejection_reason: (existing.rejection_reason as string | null) ?? null,
          });
          const exSettle = (existing.settlement_json || {}) as Record<string, unknown>;
          const exContact = (existing.contact_json || {}) as Record<string, unknown>;
          const normOpCountry = normalizeCountryLabel(existing.country_of_operation as string);
          const normNat = normalizeNationalityLabel(existing.nationality as string);
          setForm((prev) => ({
            ...prev,
            legal_name: (existing.legal_name as string) || prev.legal_name,
            username: (existing.username as string) || prev.username,
            nationality: normNat !== "Unspecified" ? normNat : prev.nationality,
            country_of_operation:
              normOpCountry !== "Unspecified" ? normOpCountry : prev.country_of_operation,
            address_text: (existing.address as string) || prev.address_text,
            trading_experience:
              (existing.trading_experience as string) || prev.trading_experience,
            contact_email: typeof exContact.email === "string" ? exContact.email : prev.contact_email,
            contact_phone: typeof exContact.phone === "string" ? exContact.phone : prev.contact_phone,
            bank_name: typeof exSettle.bank_name === "string" ? exSettle.bank_name : prev.bank_name,
            account_number: typeof exSettle.account_number === "string" ? exSettle.account_number : prev.account_number,
            account_name: typeof exSettle.account_name === "string" ? exSettle.account_name : prev.account_name,
            tiktok_handle: typeof exSettle.tiktok_handle === "string" ? exSettle.tiktok_handle : prev.tiktok_handle,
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

  async function loadIdentityStatus() {
    try {
      const response = await fetch("/api/identity/verification", { cache: "no-store" });
      const payload = await response.json().catch(() => ({}));
      if (response.ok && payload.verification) {
        setIdentityVerification(payload.verification);
      }
    } catch {
      // The application form remains available even when the status check is temporarily offline.
    }
  }

  async function startIdentityVerification() {
    setIdentityBusy(true);
    setMsg(null);
    try {
      const response = await fetch("/api/identity/verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sourceContext: "trader" }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || !payload.url) {
        setMsgTone("error");
        setMsg(payload.error || "Could not start identity verification.");
        return;
      }
      window.location.assign(String(payload.url));
    } catch {
      setMsgTone("error");
      setMsg("Network error starting identity verification.");
    } finally {
      setIdentityBusy(false);
    }
  }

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
          address_text: [form.city.trim(), form.address_text.trim()]
            .filter(Boolean)
            .join(" — "),
          trading_experience: form.trading_experience.trim(),
          contact_json: {
            email: form.contact_email.trim(),
            phone: form.contact_phone.trim(),
            tiktok_handle: form.tiktok_handle.trim() || null,
            // Private document ids only — never a public CDN URL.
            kyc_document_ref: form.document_url.trim() || null,
          },
          payment_methods: paymentMethods,
          settlement_json: {
            bank_name: form.bank_name.trim() || null,
            account_number: form.account_number.trim() || null,
            account_name: form.account_name.trim() || null,
            tiktok_handle: form.tiktok_handle.trim() || null,
            city: form.city.trim() || null,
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
        description="Verify your identity once through Didit for Connections, Ajo and Trader. Trader applications still receive a separate finance review before desk access."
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
          <section className="trc-card space-y-3 rounded-3xl p-5 sm:p-6">
            <div>
              <p className="trc-eyebrow">One TRC identity · three products</p>
              <h2 className="mt-1 font-display text-lg font-bold text-zinc-50">Platform identity verification</h2>
              <p className="mt-1 text-sm text-[var(--trc-ink-muted)]">
                Complete Didit once. The same verified identity is recognised by Connections, Ajo and Trader. If Didit cannot complete your check, a Clan Admin can review it manually.
              </p>
            </div>
            {identityVerification?.verified ? (
              <StatusBanner
                tone="success"
                title="TRC identity verified"
                message="Your identity check is active across Connections, Ajo and Trader. Your Trader application still needs separate finance approval."
              />
            ) : (
              <StatusBanner
                tone={identityVerification?.status === "rejected" || identityVerification?.status === "failed" ? "error" : "info"}
                title={
                  identityVerification?.status === "pending" || identityVerification?.status === "manual_review"
                    ? "Identity verification in progress"
                    : identityVerification?.status === "rejected" || identityVerification?.status === "failed"
                      ? "Identity verification needs attention"
                      : "Identity verification required for trader approval"
                }
                message={
                  identityVerification?.decisionReason ||
                  "Start or continue the secure Didit identity check. You can still submit your trader application while the check is pending, but finance cannot approve the trader desk until identity is verified."
                }
              />
            )}
            <div className="flex flex-wrap gap-2">
              {!identityVerification?.verified ? (
                <button
                  type="button"
                  disabled={identityBusy}
                  onClick={() => void startIdentityVerification()}
                  className="trc-gold-btn rounded-xl px-4 text-xs disabled:opacity-50"
                >
                  {identityBusy ? "Opening Didit…" : identityVerification?.status === "pending" ? "Continue Didit verification" : "Verify with Didit"}
                </button>
              ) : null}
              <button
                type="button"
                disabled={identityBusy}
                onClick={() => void loadIdentityStatus()}
                className="trc-btn-quiet rounded-xl px-4 text-xs disabled:opacity-50"
              >
                Refresh identity status
              </button>
            </div>
          </section>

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
              Complete your legal name, operating details and settlement information. Didit is the preferred identity check; private document upload is available as supporting evidence or for a requested manual review. Staff still approve each Trader application separately.
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
                Legal name
                <input
                  required
                  className="trc-field mt-1 min-h-11"
                  value={form.legal_name}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, legal_name: e.target.value }))
                  }
                />
              </label>
              <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
                Username
                <input
                  required
                  className="trc-field mt-1 min-h-11"
                  value={form.username}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, username: e.target.value }))
                  }
                />
              </label>
              <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
                Nationality
                <NationalitySelect
                  required
                  value={form.nationality}
                  onChange={(nextNationality) =>
                    setForm((prev) => ({ ...prev, nationality: nextNationality }))
                  }
                  className="trc-field mt-1 min-h-11"
                  ariaLabel="Nationality"
                />
              </label>
              <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
                Country of operation
                <CountrySelect
                  required
                  value={form.country_of_operation}
                  onChange={(nextCountry) =>
                    setForm((prev) => ({
                      ...prev,
                      country_of_operation: nextCountry,
                      city: "",
                    }))
                  }
                  className="trc-field mt-1 min-h-11"
                  ariaLabel="Country of operation"
                />
              </label>
              <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
                City / State of operation
                <CitySelect
                  country={form.country_of_operation}
                  value={form.city}
                  onChange={(nextCity) =>
                    setForm((prev) => ({ ...prev, city: nextCity }))
                  }
                  className="trc-field mt-1 min-h-11"
                  ariaLabel="City or State of operation"
                />
              </label>
              <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
                Trading experience
                <select
                  className="trc-field mt-1 min-h-11"
                  value={form.trading_experience}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      trading_experience: e.target.value,
                    }))
                  }
                >
                  <option value="">Select experience level...</option>
                  {form.trading_experience &&
                  !TRADING_EXPERIENCE_OPTIONS.includes(
                    form.trading_experience as (typeof TRADING_EXPERIENCE_OPTIONS)[number]
                  ) ? (
                    <option value={form.trading_experience}>
                      {form.trading_experience}
                    </option>
                  ) : null}
                  {TRADING_EXPERIENCE_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block text-xs font-medium text-[var(--trc-ink-soft)] sm:col-span-2">
                Street address (optional)
                <input
                  className="trc-field mt-1 min-h-11"
                  value={form.address_text}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, address_text: e.target.value }))
                  }
                />
              </label>
              <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
                Contact email
                <input
                  required
                  type="email"
                  className="trc-field mt-1 min-h-11"
                  value={form.contact_email}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, contact_email: e.target.value }))
                  }
                />
              </label>
              <label className="block text-xs font-medium text-[var(--trc-ink-soft)]">
                Contact phone
                <input
                  required
                  className="trc-field mt-1 min-h-11"
                  value={form.contact_phone}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, contact_phone: e.target.value }))
                  }
                />
              </label>
              <label className="block text-xs font-medium text-[var(--trc-ink-soft)] sm:col-span-2">
                TikTok @Handle (used to receive &amp; deliver TikTok Coins)
                <input
                  className="trc-field mt-1 min-h-11"
                  placeholder="@yourtiktokhandle"
                  value={form.tiktok_handle}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, tiktok_handle: e.target.value }))
                  }
                />
              </label>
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
                  Settlement Bank / Wallet Name
                  <div className="mt-1">
                    <BankOrWalletSelect
                      required
                      value={form.bank_name}
                      onChange={(nextBank) =>
                        setForm((prev) => ({ ...prev, bank_name: nextBank }))
                      }
                      className="trc-field min-h-11"
                      ariaLabel="Settlement Bank or Wallet Name"
                    />
                  </div>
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
              Supporting KYC document (optional — Didit identity verification is preferred; upload only when supporting documents are requested)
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
              Or paste private supporting-document reference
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
