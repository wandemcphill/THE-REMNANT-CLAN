"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { del, errMsg, get, post, rows, PILLAR_LABEL, type Pillar } from "./api";
import { btnPrimary, btnQuiet, Chip, Notice, Section } from "./ui";

interface Product { code: string; name: string; category: string; description: string; priceTrc: number; durationDays: number; refundPolicy: string }
interface Purchase { id: string; productCode: string; priceTrc: number; status: string; createdAt: number }
interface Entitlement { id: string; key: string; productCode: string; expiresAt: number; active: boolean }
interface Blocked { userId: string; username: string | null; createdAt: number }
interface Saved { id: string; name: string; pillar: string }

const when = (t: number) => new Date(t).toLocaleString();

export function AccountHub() {
  const [products, setProducts] = useState<Product[]>([]);
  const [enabled, setEnabled] = useState(false);
  const [hist, setHist] = useState<{ purchases: Purchase[]; entitlements: Entitlement[] }>({ purchases: [], entitlements: [] });
  const [blocks, setBlocks] = useState<Blocked[]>([]);
  const [searches, setSearches] = useState<Saved[]>([]);
  const [msg, setMsg] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // One key per product attempt: a double-click or retry replays the same purchase instead of charging twice.
  const keys = useRef<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const [pr, h, b, s] = await Promise.all([
        get<{ purchasesEnabled?: boolean; items?: Product[] }>("products"),
        get<{ purchases?: Purchase[]; entitlements?: Entitlement[] }>("purchases"),
        get<{ items?: Blocked[] }>("blocks"),
        get<{ items?: Saved[] }>("searches"),
      ]);
      setProducts(rows(pr)); setEnabled(Boolean(pr.purchasesEnabled));
      setHist({ purchases: h.purchases ?? [], entitlements: h.entitlements ?? [] });
      setBlocks(rows(b)); setSearches(rows(s));
    } catch (e) { setMsg({ kind: "error", text: errMsg(e) }); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function act(id: string, fn: () => Promise<unknown>, ok: string) {
    setBusy(id); setMsg(null);
    try { await fn(); setMsg({ kind: "success", text: ok }); await load(); } catch (e) { setMsg({ kind: "error", text: errMsg(e) }); } finally { setBusy(null); }
  }
  const buy = (p: Product) => {
    keys.current[p.code] ??= crypto.randomUUID();
    return act(p.code, async () => { await post("purchases", { productCode: p.code, idempotencyKey: keys.current[p.code] }); delete keys.current[p.code]; }, `${p.name} is active.`);
  };

  return (
    <div className="space-y-4">
      {msg ? <Notice kind={msg.kind}>{msg.text}</Notice> : null}
      <Section title="Boosts and extras" hint="Paid on your existing TRC Coin balance. Event listing and featured placement are here too. A paid post only changes order among people who already fit the filters, blocks, age, and privacy. It never skips them.">
        {!enabled ? <Notice>Purchases are not switched on yet.</Notice> : null}
        <ul className="grid gap-3 sm:grid-cols-2">
          {products.map((p) => (
            <li key={p.code} className="rounded-xl border border-[var(--trc-border)] p-3">
              <div className="flex items-start justify-between gap-2"><h3 className="font-semibold">{p.name}</h3><Chip tone="info">{p.priceTrc} TRC</Chip></div>
              <p className="mt-1 text-sm text-[var(--trc-ink-muted)]">{p.description}</p>
              <p className="mt-1 text-xs text-[var(--trc-ink-muted)]">{p.durationDays} days · {p.refundPolicy === "full_before_use" ? "Refundable within an hour" : "Non-refundable"}</p>
              <button className={`${btnPrimary} mt-2`} disabled={!enabled || busy === p.code} onClick={() => window.confirm(`Pay ${p.priceTrc} TRC for ${p.name}?`) && buy(p)}>{busy === p.code ? "Processing…" : "Get it"}</button>
            </li>
          ))}
        </ul>
        {products.length === 0 ? <p className="text-sm text-[var(--trc-ink-muted)]">Nothing is on sale right now.</p> : null}
      </Section>

      <Section title="Active and past purchases">
        {hist.entitlements.some((e) => e.active) ? <ul className="mb-3 flex flex-wrap gap-2">{hist.entitlements.filter((e) => e.active).map((e) => <li key={e.id}><Chip tone="ok">{e.productCode} · until {when(e.expiresAt)}</Chip></li>)}</ul> : null}
        {hist.purchases.length === 0 ? <p className="text-sm text-[var(--trc-ink-muted)]">No purchases yet.</p> : (
          <ul className="divide-y divide-[var(--trc-border)]">
            {hist.purchases.map((p) => (
              <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
                <span>{p.productCode} · {p.priceTrc} TRC · {when(p.createdAt)}</span>
                <span className="flex items-center gap-2"><Chip tone={p.status === "completed" ? "ok" : p.status === "failed" ? "warn" : "plain"}>{p.status}</Chip>
                  {p.status === "completed" ? <button className={`${btnQuiet} !min-h-8`} disabled={busy === p.id} onClick={() => act(p.id, () => post(`purchases/${p.id}/refund`), "Refunded to your TRC wallet.")}>Request refund</button> : null}</span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      <Section title="Blocked members" hint="Blocking is mutual: you will not see each other anywhere in Connections or in chat.">
        {blocks.length === 0 ? <p className="text-sm text-[var(--trc-ink-muted)]">You have not blocked anyone.</p> : (
          <ul className="divide-y divide-[var(--trc-border)]">{blocks.map((b) => <li key={b.userId} className="flex items-center justify-between py-2 text-sm"><span>@{b.username ?? "member"} · {when(b.createdAt)}</span><button className={`${btnQuiet} !min-h-8`} disabled={busy === b.userId} onClick={() => act(b.userId, () => del(`blocks/${b.userId}`), "Unblocked.")}>Unblock</button></li>)}</ul>
        )}
      </Section>

      <Section title="Saved searches">
        {searches.length === 0 ? <p className="text-sm text-[var(--trc-ink-muted)]">Save a search from the Love, Friends or Nikah filters.</p> : (
          <ul className="divide-y divide-[var(--trc-border)]">{searches.map((s) => <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm"><span>{s.name} <Chip>{PILLAR_LABEL[s.pillar as Pillar] ?? s.pillar}</Chip></span><span className="flex gap-2"><Link href={`/connections/${s.pillar}?search=${encodeURIComponent(s.id)}`} className={`${btnQuiet} !min-h-8`}>Open</Link><button className={`${btnQuiet} !min-h-8`} disabled={busy === s.id} onClick={() => act(s.id, () => del(`searches/${s.id}`), "Search deleted.")}>Delete</button></span></li>)}</ul>
        )}
      </Section>
    </div>
  );
}
