/**
 * Monetisation through the EXISTING TRC Coin ledger only (trc_connections_post -> trc_coin_post_transaction).
 * No second wallet, no minting, no direct balance writes. Every posting carries an idempotency key, so a retry,
 * double-click or crash-and-resume can never charge twice. Paid status never changes eligibility (see discovery).
 */
import { fail } from "../settings";
import { StoreConflictError } from "../store";
import type { EntitlementRow, ProductRow, PurchaseRow } from "../types";
import { DAY_MS, HOUR_MS, type Deps } from "./deps";
import { requireViewer } from "./facts";
import { audit, int, needUuid, text } from "./util";

const REVENUE = "platform:trc_coin:connections_revenue";
const wallet = (u: string) => `user:${u}:trc_coin`;

export const listProducts = async (deps: Deps) => (await deps.store.select("products", { isActive: true }, { order: ["priceTrc", "asc"] }))
  .map((p) => ({ code: p.code, name: p.name, category: p.category, description: p.description, priceTrc: p.priceTrc, durationDays: p.durationDays, refundPolicy: p.refundPolicy, displayPrices: p.displayPrices }));

async function grantEntitlement(deps: Deps, p: ProductRow, purchase: PurchaseRow): Promise<EntitlementRow> {
  const now = deps.now();
  // Stacking: a repeat purchase extends from the end of the current period instead of overlapping it.
  const live = (await deps.store.select("entitlements", { userId: purchase.userId, entitlementKey: p.entitlementKey, status: "active", expiresAt: { gt: now } }, { order: ["expiresAt", "desc"], limit: 1 }))[0];
  const startsAt = live ? live.expiresAt : now;
  return deps.store.insert("entitlements", {
    userId: purchase.userId, entitlementKey: p.entitlementKey, productCode: p.code, purchaseId: purchase.id, startsAt, expiresAt: startsAt + p.durationDays * DAY_MS, status: "active", createdAt: now,
  });
}

export async function purchase(deps: Deps, userId: string, productCode: string, idempotencyKey: string) {
  if (!deps.flags.purchases()) return fail(503, "purchases_disabled", "Purchases are not enabled yet");
  if (!deps.store.poster) return fail(503, "ledger_unavailable", "The TRC wallet is unavailable right now");
  await requireViewer(deps, userId);
  const key = text(idempotencyKey, 80, 8, "Idempotency key");
  const product = await deps.store.one("products", { code: text(productCode, 60, 1, "Product") });
  if (!product || !product.isActive) return fail(404, "not_found", "Product not found");
  const now = deps.now();

  let pur = await deps.store.one("purchases", { idempotencyKey: key });
  if (pur) {
    if (pur.userId !== userId || pur.productCode !== product.code) return fail(409, "idempotency_conflict", "That key was already used for a different purchase");
    if (pur.status === "completed") return { purchase: pur, replayed: true };
    if (pur.status === "failed") return fail(409, "purchase_failed", pur.failureReason ?? "That purchase failed. Start a new one.");
    if (pur.status === "refunded") return { purchase: pur, replayed: true };
    // pending: resume below (the ledger post is idempotent)
  } else {
    const today = await deps.store.count("purchases", { userId, productCode: product.code, status: "completed", createdAt: { gt: now - DAY_MS } });
    if (today >= product.maxPerDay) return fail(429, "daily_limit", `You can buy this up to ${product.maxPerDay} times a day`);
    try {
      pur = await deps.store.insert("purchases", {
        userId, productCode: product.code, priceTrc: product.priceTrc, status: "pending", idempotencyKey: key, ledgerReference: null,
        ledgerTxnId: null, refundTxnId: null, entitlementId: null, failureReason: null, createdAt: now, completedAt: null, refundedAt: null,
      });
    } catch (e) {
      if (e instanceof StoreConflictError) return fail(409, "in_progress", "This purchase is already being processed");
      throw e;
    }
  }

  const reference = `CONN-${pur.id.slice(0, 8).toUpperCase()}`;
  let txnId = pur.ledgerTxnId;
  if (!txnId) {
    try {
      const res = await deps.store.poster.post({
        reference, idempotency_key: `connections:purchase:${pur.id}`, actor_user_id: userId, reason: "connections_purchase",
        metadata: { product: product.code, purchase_id: pur.id },
        postings: [
          { account_code: wallet(userId), amount: -pur.priceTrc, reason: "connections_purchase" },
          { account_code: REVENUE, amount: pur.priceTrc, reason: "connections_purchase" },
        ],
      });
      txnId = res.transaction_id;
      await deps.store.update("purchases", { id: pur.id }, { ledgerReference: reference, ledgerTxnId: txnId });
    } catch (e) {
      const msg = e instanceof Error ? e.message : "Payment failed";
      if (/insufficient/i.test(msg)) {
        await deps.store.update("purchases", { id: pur.id, status: "pending" }, { status: "failed", failureReason: "Insufficient TRC Coin balance" });
        return fail(402, "insufficient_funds", "You do not have enough TRC Coin for this purchase");
      }
      // Unknown outcome (timeout etc.): stay pending so a retry with the SAME key resolves it via ledger idempotency.
      return fail(502, "ledger_error", "We could not complete the payment. You have not been charged twice; please retry.");
    }
  }
  let ent: EntitlementRow | null = pur.entitlementId ? await deps.store.one("entitlements", { id: pur.entitlementId }) : null;
  if (!ent) ent = await grantEntitlement(deps, product, pur);
  const [done] = await deps.store.update("purchases", { id: pur.id }, { status: "completed", entitlementId: ent.id, completedAt: deps.now(), ledgerReference: reference, ledgerTxnId: txnId });
  await audit(deps, { id: userId }, "purchase_completed", "purchase", pur.id, { product: product.code, priceTrc: pur.priceTrc });
  await deps.notifier.notify({ recipientId: userId, kind: "connections", title: `${product.name} activated`, body: `Active until ${new Date(ent.expiresAt).toISOString().slice(0, 10)}.`, url: "/connections/account", contextType: "connections_purchase", contextId: pur.id });
  return { purchase: done, entitlement: ent, replayed: false };
}

async function doRefund(deps: Deps, pur: PurchaseRow, actor: { id: string; role?: string }, reason: string) {
  if (!deps.store.poster) return fail(503, "ledger_unavailable", "The TRC wallet is unavailable right now");
  if (pur.status !== "completed") return fail(409, "invalid_state", "Only completed purchases can be refunded");
  const res = await deps.store.poster.post({
    reference: `CONN-R-${pur.id.slice(0, 8).toUpperCase()}`, idempotency_key: `connections:refund:${pur.id}`, actor_user_id: actor.id, reason: "connections_refund",
    metadata: { purchase_id: pur.id, reason },
    postings: [
      { account_code: REVENUE, amount: -pur.priceTrc, reason: "connections_refund" },
      { account_code: wallet(pur.userId), amount: pur.priceTrc, reason: "connections_refund" },
    ],
  });
  const now = deps.now();
  if (pur.entitlementId) await deps.store.update("entitlements", { id: pur.entitlementId }, { status: "refunded", expiresAt: now });
  const [u] = await deps.store.update("purchases", { id: pur.id }, { status: "refunded", refundTxnId: res.transaction_id, refundedAt: now });
  await audit(deps, actor, "purchase_refunded", "purchase", pur.id, { reason, priceTrc: pur.priceTrc });
  await deps.notifier.notify({ recipientId: pur.userId, kind: "connections", title: "Purchase refunded", body: `${pur.priceTrc} TRC Coin was returned to your wallet.`, url: "/connections/account", contextType: "connections_purchase", contextId: pur.id });
  return u;
}

/** Member self-service: only products whose policy is full_before_use, within one hour. Everything else goes to support. */
export async function requestRefund(deps: Deps, userId: string, purchaseId: string) {
  const pur = await deps.store.one("purchases", { id: needUuid(purchaseId, "purchase id"), userId });
  if (!pur) return fail(404, "not_found", "Purchase not found");
  const product = await deps.store.one("products", { code: pur.productCode });
  if (pur.status === "refunded") return pur;
  if (!product || product.refundPolicy !== "full_before_use") return fail(403, "not_refundable", "This purchase is not eligible for an automatic refund. Contact support.");
  if (deps.now() - (pur.completedAt ?? pur.createdAt) > HOUR_MS) return fail(403, "refund_window", "The automatic refund window has closed. Contact support.");
  return doRefund(deps, pur, { id: userId }, "member_requested");
}

export async function adminRefund(deps: Deps, actor: { id: string; role: string }, purchaseId: string, reason: string) {
  const pur = await deps.store.one("purchases", { id: needUuid(purchaseId, "purchase id") });
  if (!pur) return fail(404, "not_found", "Purchase not found");
  if (text(reason, 300).length < 3) return fail(400, "reason_required", "A refund reason is required");
  return doRefund(deps, pur, actor, reason);
}

export async function purchaseHistory(deps: Deps, userId: string) {
  const [purchases, ents] = await Promise.all([
    deps.store.select("purchases", { userId }, { order: ["createdAt", "desc"], limit: 100 }),
    deps.store.select("entitlements", { userId }, { order: ["expiresAt", "desc"], limit: 50 }),
  ]);
  const now = deps.now();
  return {
    purchases: purchases.map((p) => ({ id: p.id, productCode: p.productCode, priceTrc: p.priceTrc, status: p.status, createdAt: p.createdAt, reference: p.ledgerReference })),
    entitlements: ents.map((e) => ({ id: e.id, key: e.entitlementKey, productCode: e.productCode, startsAt: e.startsAt, expiresAt: e.expiresAt, active: e.status === "active" && e.expiresAt > now && e.startsAt <= now, status: e.status })),
  };
}

// ------------------------------------------------------------------ admin
export async function updateProduct(deps: Deps, actor: { id: string; role: string }, code: string, input: Record<string, unknown>) {
  const p = await deps.store.one("products", { code });
  if (!p) return fail(404, "not_found", "Product not found");
  const patch: Partial<ProductRow> = { updatedBy: actor.id, updatedAt: deps.now() };
  if ("priceTrc" in input) {
    const n = Number(input.priceTrc);
    if (!Number.isFinite(n) || n <= 0 || n > 1_000_000) return fail(400, "invalid_input", "Price must be a positive number");
    patch.priceTrc = Math.round(n * 10_000) / 10_000;
  }
  if ("isActive" in input) patch.isActive = Boolean(input.isActive);
  if ("durationDays" in input) patch.durationDays = int(input.durationDays, 1, 366, p.durationDays);
  if ("maxPerDay" in input) patch.maxPerDay = int(input.maxPerDay, 1, 50, p.maxPerDay);
  const [u] = await deps.store.update("products", { code }, patch);
  await audit(deps, actor, "product_updated", "product", code, { before: { priceTrc: p.priceTrc, isActive: p.isActive }, after: { priceTrc: u.priceTrc, isActive: u.isActive } });
  return u;
}

/** Aggregates only: no per-member PII. */
export async function revenueReport(deps: Deps, sinceMs: number) {
  const rows = await deps.store.select("purchases", { createdAt: { gte: sinceMs } });
  const by = new Map<string, { code: string; completed: number; refunded: number; failed: number; grossTrc: number; refundedTrc: number }>();
  for (const r of rows) {
    const e = by.get(r.productCode) ?? { code: r.productCode, completed: 0, refunded: 0, failed: 0, grossTrc: 0, refundedTrc: 0 };
    if (r.status === "completed") { e.completed += 1; e.grossTrc += r.priceTrc; }
    if (r.status === "refunded") { e.refunded += 1; e.grossTrc += r.priceTrc; e.refundedTrc += r.priceTrc; }
    if (r.status === "failed") e.failed += 1;
    by.set(r.productCode, e);
  }
  const products = [...by.values()];
  return { since: sinceMs, products, totals: { grossTrc: products.reduce((s, p) => s + p.grossTrc, 0), refundedTrc: products.reduce((s, p) => s + p.refundedTrc, 0), netTrc: products.reduce((s, p) => s + p.grossTrc - p.refundedTrc, 0) } };
}
