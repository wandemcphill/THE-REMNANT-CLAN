"use client";

import { useCallback, useEffect, useState } from "react";
import { errMsg, get, patch, post, rows } from "@/components/connections/api";
import { btnPrimary, btnQuiet, Chip, Field, Notice, Section, Select } from "@/components/connections/ui";

type TabId = "overview" | "media" | "reports" | "verification" | "products" | "purchases" | "questions" | "settings" | "audit";
const TABS: Array<{ id: TabId; label: string }> = [
  { id: "overview", label: "Overview" }, { id: "media", label: "Media" }, { id: "reports", label: "Reports" }, { id: "verification", label: "Verification" },
  { id: "products", label: "Products" }, { id: "purchases", label: "Purchases" }, { id: "questions", label: "Questions" }, { id: "settings", label: "Blueprint" }, { id: "audit", label: "Audit log" },
];
const when = (t: number | null | undefined) => (t ? new Date(t).toLocaleString() : "—");
type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

function Flat({ data }: { data: unknown }) {
  if (data === null || typeof data !== "object") return <span>{String(data)}</span>;
  return (
    <dl className="grid gap-x-6 gap-y-1 sm:grid-cols-2 lg:grid-cols-3">
      {Object.entries(data as Row).map(([k, v]) => (
        <div key={k} className="rounded-lg border border-[var(--trc-border)] p-2">
          <dt className="text-xs uppercase tracking-wide text-[var(--trc-ink-muted)]">{k.replace(/([A-Z])/g, " $1")}</dt>
          <dd className="text-sm font-semibold">{v !== null && typeof v === "object" ? <Flat data={v} /> : String(v)}</dd>
        </div>
      ))}
    </dl>
  );
}

export function AdminConnectionsDeskClient() {
  const [tab, setTab] = useState<TabId>("overview");
  const [data, setData] = useState<unknown>(null);
  const [days, setDays] = useState("30");
  const [msg, setMsg] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setData(null);
    try {
      const path = { overview: `admin/overview?days=${days}`, media: "admin/media", reports: "admin/reports", verification: "admin/verification", products: "admin/products", purchases: "admin/purchases", questions: "admin/questions", settings: "admin/settings", audit: "admin/audit" }[tab];
      setData(await get(path));
    } catch (e) { setMsg({ kind: "error", text: errMsg(e) }); setData({}); }
  }, [tab, days]);
  useEffect(() => { void load(); }, [load]);

  async function act(fn: () => Promise<unknown>, ok: string, needReason = false) {
    if (needReason && reason.trim().length < 3) { setMsg({ kind: "error", text: "Enter a reason (at least 3 characters) first." }); return; }
    setBusy(true); setMsg(null);
    try { await fn(); setMsg({ kind: "success", text: ok }); setReason(""); await load(); } catch (e) { setMsg({ kind: "error", text: errMsg(e) }); } finally { setBusy(false); }
  }
  const items = rows((data ?? {}) as { items?: Row[] });
  const reasonField = (
    <Field label="Reason (recorded in the audit log)"><input className="trc-field min-h-10 w-full rounded-xl px-3" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
  );

  return (
    <div className="space-y-4">
      <nav aria-label="Connections desk" className="flex flex-wrap gap-1.5">{TABS.map((t) => <Chip key={t.id} active={tab === t.id} tone={tab === t.id ? "info" : "plain"} onClick={() => { setMsg(null); setTab(t.id); }}>{t.label}</Chip>)}</nav>
      {msg ? <Notice kind={msg.kind}>{msg.text}</Notice> : null}
      {data === null ? <p role="status" className="text-sm text-[var(--trc-ink-muted)]">Loading…</p> : null}

      {tab === "overview" && data ? (
        <Section title="Aggregate analytics" hint="Counts and totals only. No names, photos, answers, dates of birth or message content appear here." action={<div className="w-32"><Select value={days} onChange={setDays} options={[{ value: "7", label: "7 days" }, { value: "30", label: "30 days" }, { value: "90", label: "90 days" }]} /></div>}>
          <Flat data={data} />
          <div className="mt-4 border-t border-[var(--trc-border)] pt-3">
            <h3 className="mb-2 text-sm font-semibold">Suspend or reinstate a member</h3>
            <SuspendTool onDone={(m) => setMsg({ kind: "success", text: m })} onError={(m) => setMsg({ kind: "error", text: m })} />
          </div>
        </Section>
      ) : null}

      {tab === "media" ? (
        <Section title="Media awaiting review" hint="Reviewers see the unblurred image through a two-minute signed link. Approve only if it follows the rules.">
          {reasonField}
          {items.length === 0 && data ? <p className="mt-2 text-sm text-[var(--trc-ink-muted)]">The queue is empty.</p> : null}
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((m) => (
              <li key={m.id} className="space-y-2 rounded-xl border border-[var(--trc-border)] p-3">
                {m.reviewUrl ? (m.kind === "photo"
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={m.reviewUrl} alt="Pending upload" className="aspect-square w-full rounded-lg object-cover" />
                  : <video src={m.reviewUrl} controls preload="metadata" className="aspect-video w-full rounded-lg bg-black" />) : <p className="text-sm">No preview available.</p>}
                <p className="text-xs text-[var(--trc-ink-muted)]">{m.kind}{m.isIntro ? " · intro" : ""}{m.isPrivateAlbum ? " · private album" : ""} · {when(m.createdAt)}<br />Owner {String(m.ownerUserId).slice(0, 8)}…</p>
                <div className="flex gap-2">
                  <button className={btnPrimary} disabled={busy} onClick={() => act(() => post(`admin/media/${m.id}/moderate`, { decision: "approved", reason: reason || "approved" }), "Approved.")}>Approve</button>
                  <button className={btnQuiet} disabled={busy} onClick={() => act(() => post(`admin/media/${m.id}/moderate`, { decision: "rejected", reason }), "Rejected.", true)}>Reject</button>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {tab === "reports" ? (
        <Section title="Open reports">
          {reasonField}
          {items.length === 0 && data ? <p className="mt-2 text-sm text-[var(--trc-ink-muted)]">No open reports.</p> : null}
          <ul className="mt-3 space-y-3">
            {items.map((r) => (
              <li key={r.id} className="rounded-xl border border-[var(--trc-border)] p-3 text-sm">
                <div className="flex flex-wrap items-center gap-1.5"><Chip tone="warn">{r.reason}</Chip><Chip>{r.targetType}</Chip><Chip>{r.status}</Chip><span className="text-xs text-[var(--trc-ink-muted)]">{when(r.createdAt)}</span></div>
                {r.details ? <p className="mt-1">{r.details}</p> : null}
                <p className="mt-1 break-all text-xs text-[var(--trc-ink-muted)]">Target member: {r.targetUserId ?? "—"}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <button className={btnQuiet} disabled={busy} onClick={() => act(() => post(`admin/reports/${r.id}`, { status: "under_review", resolution: reason }), "Marked under review.")}>Under review</button>
                  <button className={btnPrimary} disabled={busy} onClick={() => act(() => post(`admin/reports/${r.id}`, { status: "resolved", resolution: reason }), "Resolved.", true)}>Resolve</button>
                  <button className={btnQuiet} disabled={busy} onClick={() => act(() => post(`admin/reports/${r.id}`, { status: "dismissed", resolution: reason }), "Dismissed.", true)}>Dismiss</button>
                  {r.targetUserId ? <button className={btnQuiet} disabled={busy} onClick={() => act(() => post(`admin/profiles/${r.targetUserId}/suspend`, { reason }), "Member suspended.", true)}>Suspend member</button> : null}
                </div>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {tab === "verification" ? (
        <Section title="Manual verification reviews" hint="Never mark someone verified without checking their evidence. A reason is required and recorded.">
          {reasonField}
          {items.length === 0 && data ? <p className="mt-2 text-sm text-[var(--trc-ink-muted)]">Nothing to review.</p> : null}
          <ul className="mt-3 space-y-3">
            {items.map((v) => (
              <li key={v.id} className="rounded-xl border border-[var(--trc-border)] p-3 text-sm">
                <p className="break-all">Member {v.userId} · requested {when(v.createdAt)}</p>
                {v.decisionReason ? <p className="mt-1 text-[var(--trc-ink-soft)]">Member note: {v.decisionReason}</p> : null}
                {v.evidenceRef ? <p className="mt-1 break-all text-xs">Evidence: {v.evidenceRef}</p> : null}
                <div className="mt-2 flex gap-2">
                  <button className={btnPrimary} disabled={busy} onClick={() => act(() => post(`admin/verification/${v.id}/decide`, { decision: "verified", reason }), "Marked verified.", true)}>Verify</button>
                  <button className={btnQuiet} disabled={busy} onClick={() => act(() => post(`admin/verification/${v.id}/decide`, { decision: "rejected", reason }), "Rejected.", true)}>Reject</button>
                </div>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {tab === "products" ? (
        <Section title="Products and pricing" hint="Prices are in TRC Coin and charged through the existing wallet ledger. Changes apply to new purchases only.">
          <ul className="space-y-3">{items.map((p) => <ProductEditor key={p.code} p={p} busy={busy} onSave={(body) => act(() => patch(`admin/products/${p.code}`, body), `${p.name} updated.`)} />)}</ul>
        </Section>
      ) : null}

      {tab === "purchases" ? (
        <Section title="Recent purchases">
          {reasonField}
          <ul className="mt-3 divide-y divide-[var(--trc-border)]">
            {items.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="break-all">{p.productCode} · {p.priceTrc} TRC · {when(p.createdAt)} · {String(p.userId).slice(0, 8)}…</span>
                <span className="flex items-center gap-2"><Chip tone={p.status === "completed" ? "ok" : p.status === "failed" ? "warn" : "plain"}>{p.status}</Chip>{p.status === "completed" ? <button className={`${btnQuiet} !min-h-8`} disabled={busy} onClick={() => window.confirm("Refund this purchase to the member's wallet?") && act(() => post(`admin/purchases/${p.id}/refund`, { reason }), "Refunded.", true)}>Refund</button> : null}</span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {tab === "questions" ? (
        <Section title="Question bank" hint="Deactivating a question removes it from new scoring. Existing answers are kept.">
          <ul className="divide-y divide-[var(--trc-border)]">
            {items.map((q) => (
              <li key={q.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span className="min-w-0 flex-1"><span className="mr-2 text-xs text-[var(--trc-ink-muted)]">{q.category} · weight {q.weight}</span>{q.prompt}</span>
                <span className="flex items-center gap-2">
                  <button className={`${btnQuiet} !min-h-8`} disabled={busy || q.weight <= 1} onClick={() => act(() => patch(`admin/questions/${q.id}`, { weight: q.weight - 1 }), "Weight lowered.")}>−</button>
                  <button className={`${btnQuiet} !min-h-8`} disabled={busy || q.weight >= 10} onClick={() => act(() => patch(`admin/questions/${q.id}`, { weight: q.weight + 1 }), "Weight raised.")}>+</button>
                  <button className={`${btnQuiet} !min-h-8`} disabled={busy} onClick={() => act(() => patch(`admin/questions/${q.id}`, { isActive: !q.isActive }), q.isActive ? "Deactivated." : "Activated.")}>{q.isActive ? "Deactivate" : "Activate"}</button>
                </span>
              </li>
            ))}
          </ul>
        </Section>
      ) : null}

      {tab === "settings" && data ? <BlueprintSettings value={(data as { blueprint?: Row }).blueprint ?? {}} busy={busy} onSave={(b) => act(() => patch("admin/settings", b), "Blueprint settings saved.")} /> : null}

      {tab === "audit" ? (
        <Section title="Audit log" hint="Append-only. Newest first.">
          <ul className="divide-y divide-[var(--trc-border)] text-sm">
            {items.map((a) => <li key={a.id} className="py-2"><span className="font-semibold">{a.action}</span> <span className="text-[var(--trc-ink-muted)]">· {a.actorRole ?? "system"} {a.actorUserId ? String(a.actorUserId).slice(0, 8) + "…" : ""} · {a.subjectType ?? ""} {a.subjectId ? String(a.subjectId).slice(0, 8) + "…" : ""} · {when(a.createdAt)}</span></li>)}
          </ul>
        </Section>
      ) : null}
    </div>
  );
}

function SuspendTool({ onDone, onError }: { onDone: (m: string) => void; onError: (m: string) => void }) {
  const [id, setId] = useState("");
  const [why, setWhy] = useState("");
  const go = async (action: "suspend" | "reinstate") => {
    try { await post(`admin/profiles/${id.trim()}/${action}`, { reason: why }); onDone(action === "suspend" ? "Member suspended." : "Member reinstated."); setId(""); setWhy(""); } catch (e) { onError(errMsg(e)); }
  };
  return (
    <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto_auto]">
      <input className="trc-field min-h-10 rounded-xl px-3 text-sm" placeholder="Member ID (uuid)" value={id} onChange={(e) => setId(e.target.value)} aria-label="Member ID" />
      <input className="trc-field min-h-10 rounded-xl px-3 text-sm" placeholder="Reason" value={why} onChange={(e) => setWhy(e.target.value)} aria-label="Reason" />
      <button className={btnQuiet} disabled={!id || why.trim().length < 3} onClick={() => window.confirm("Suspend this member? Their matches and requests will end.") && go("suspend")}>Suspend</button>
      <button className={btnQuiet} disabled={!id || why.trim().length < 3} onClick={() => go("reinstate")}>Reinstate</button>
    </div>
  );
}

function ProductEditor({ p, busy, onSave }: { p: Row; busy: boolean; onSave: (b: Row) => void }) {
  const [price, setPrice] = useState(String(p.priceTrc));
  return (
    <li className="flex flex-wrap items-end justify-between gap-3 rounded-xl border border-[var(--trc-border)] p-3 text-sm">
      <div><p className="font-semibold">{p.name} <span className="font-normal text-[var(--trc-ink-muted)]">({p.code})</span></p><p className="text-xs text-[var(--trc-ink-muted)]">{p.durationDays} days · {p.refundPolicy} · max {p.maxPerDay}/day</p></div>
      <div className="flex items-end gap-2">
        <label className="block"><span className="mb-1 block text-xs">Price (TRC)</span><input type="number" min={0.0001} step="any" className="trc-field min-h-10 w-28 rounded-xl px-3" value={price} onChange={(e) => setPrice(e.target.value)} /></label>
        <button className={btnPrimary} disabled={busy || Number(price) <= 0} onClick={() => onSave({ priceTrc: Number(price) })}>Save price</button>
        <button className={btnQuiet} disabled={busy} onClick={() => onSave({ isActive: !p.isActive })}>{p.isActive ? "Switch off" : "Switch on"}</button>
      </div>
    </li>
  );
}

const BP_FIELDS: Array<[string, string]> = [["importantWeight", "Important weight"], ["flexibleWeight", "Flexible weight"], ["mustHaveWeight", "Must-have weight"], ["defaultThreshold", "Default fit %"], ["minThreshold", "Minimum fit %"], ["maxThreshold", "Maximum fit %"], ["freeMaxBlueprints", "Free Blueprints"], ["premiumMaxBlueprints", "Premium Blueprints"], ["freeRecommendationLimit", "Free matches shown"], ["premiumRecommendationLimit", "Premium matches shown"], ["reconcileHours", "Reconcile every (hours)"], ["notifyCooldownHours", "Alert cooldown (hours)"]];
function BlueprintSettings({ value, busy, onSave }: { value: Row; busy: boolean; onSave: (b: Row) => void }) {
  const [v, setV] = useState<Row>(value);
  return (
    <Section title="Blueprint and Blueprint Watch settings" hint="Changes take effect on the next scoring or alert run. Each save is audited.">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {BP_FIELDS.map(([k, l]) => <Field key={k} label={l}><input type="number" className="trc-field min-h-10 w-full rounded-xl px-3" value={v[k] ?? ""} onChange={(e) => setV({ ...v, [k]: e.target.value === "" ? "" : Number(e.target.value) })} /></Field>)}
      </div>
      <div className="mt-3 flex flex-wrap gap-4 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(v.enabled)} onChange={(e) => setV({ ...v, enabled: e.target.checked })} /> Blueprint enabled</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={Boolean(v.freeWatch)} onChange={(e) => setV({ ...v, freeWatch: e.target.checked })} /> Watch free for everyone</label>
      </div>
      <button className={`${btnPrimary} mt-3`} disabled={busy} onClick={() => onSave(v)}>Save settings</button>
    </Section>
  );
}
