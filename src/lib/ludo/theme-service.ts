import { randomUUID } from "node:crypto";
import { isLedgerEnabled, postThemePurchase, type LudoLedgerDeps } from "./ledger";
import type { LudoMatchService } from "./match-service";
import { fail, type LudoStore, type OwnershipRecord, type PurchaseRecord, type ServiceResult, type ThemeKind, type ThemeRecord } from "./types";

const REQUEST_ID = /^[A-Za-z0-9_-]{8,64}$/;
const THEME_ID = /^[a-z0-9_]{2,40}$/;
const SLOT_KINDS: ThemeKind[] = ["board", "dice", "tokens", "background", "sfx", "animation"];
const DAY_MS = 86_400_000;

export interface CatalogueItem extends ThemeRecord {
  owned: boolean;
  ownership: "starter" | "permanent" | "rental" | null;
  rentalExpiresAtMs: number | null;
  equipped: boolean;
  /** Rental price for each configured duration, computed server-side. */
  rentalOptions: Array<{ days: number; priceTrc: number }>;
}

/** Rental price is quoted per 7 days and scales linearly (rounded up to 2 dp). Never taken from the client. */
export function rentalPriceFor(theme: Pick<ThemeRecord, "rentalPriceTrc">, days: number): number | null {
  if (theme.rentalPriceTrc === null || theme.rentalPriceTrc <= 0) return null;
  return Math.ceil(((theme.rentalPriceTrc * days) / 7) * 100) / 100;
}

export class LudoThemeService {
  constructor(
    private readonly deps: { store: LudoStore; matches: LudoMatchService; ledger?: LudoLedgerDeps | null; now?: () => number }
  ) {}

  private now(): number {
    return (this.deps.now ?? (() => Date.now()))();
  }
  private get store(): LudoStore {
    return this.deps.store;
  }

  private active(o: OwnershipRecord): boolean {
    return o.expiresAtMs === null || o.expiresAtMs > this.now();
  }

  async owns(userId: string, theme: ThemeRecord): Promise<boolean> {
    if (theme.isFreeStarter) return true;
    const own = (await this.store.listOwnership(userId)).find((o) => o.themeId === theme.id);
    return Boolean(own && this.active(own));
  }

  async catalogue(userId: string): Promise<ServiceResult<{ items: CatalogueItem[]; equipped: Record<string, string>; purchasesEnabled: boolean }>> {
    const settings = await this.deps.matches.settings();
    const themes = await this.store.listThemes(true);
    const own = new Map((await this.store.listOwnership(userId)).filter((o) => this.active(o)).map((o) => [o.themeId, o]));
    const equipped = await this.resolveEquipped(userId);
    const items: CatalogueItem[] = themes.map((t) => {
      const o = own.get(t.id);
      const kindOwned = t.isFreeStarter ? "starter" : o ? (o.expiresAtMs === null ? "permanent" : "rental") : null;
      return {
        ...t,
        owned: kindOwned !== null,
        ownership: kindOwned,
        rentalExpiresAtMs: o?.expiresAtMs ?? null,
        equipped: Object.values(equipped).includes(t.id),
        rentalOptions: settings.rentalDurationsDays
          .map((days) => ({ days, priceTrc: rentalPriceFor(t, days) ?? 0 }))
          .filter((r) => r.priceTrc > 0),
      };
    });
    return { ok: true, items, equipped, purchasesEnabled: isLedgerEnabled(this.deps.ledger) };
  }

  /** Equipped themes with a safe fallback: anything the user no longer owns (expired rental) falls back to the starter board. */
  async resolveEquipped(userId: string): Promise<Record<string, string>> {
    const slots = await this.store.getEquipped(userId);
    const out: Record<string, string> = {};
    for (const [slot, themeId] of Object.entries(slots)) {
      const theme = await this.store.getTheme(themeId);
      if (theme && theme.isActive && (await this.owns(userId, theme))) out[slot] = themeId;
    }
    out.board ??= "classic";
    return out;
  }

  async equippedFor(userIds: string[]): Promise<Record<string, Record<string, string>>> {
    const out: Record<string, Record<string, string>> = {};
    for (const id of userIds) out[id] = await this.resolveEquipped(id);
    return out;
  }

  async equip(userId: string, themeId: string): Promise<ServiceResult<{ equipped: Record<string, string> }>> {
    if (!THEME_ID.test(themeId ?? "")) return fail(400, "BAD_THEME", "Unknown theme");
    const theme = await this.store.getTheme(themeId);
    if (!theme || !theme.isActive) return fail(404, "THEME_NOT_FOUND", "Theme not found");
    if (!SLOT_KINDS.includes(theme.kind)) return fail(400, "NOT_EQUIPPABLE", "Bundles unlock their items; equip the individual items");
    if (!(await this.owns(userId, theme))) return fail(403, "NOT_OWNED", "You do not own this theme");
    const slots = await this.store.getEquipped(userId);
    slots[theme.kind] = theme.id;
    await this.store.setEquipped(userId, slots);
    return { ok: true, equipped: await this.resolveEquipped(userId) };
  }

  /**
   * Buys or rents a cosmetic for the caller only (there is deliberately no gifting/transfer path). The price is
   * computed here from the catalogue; the request carries only the theme id, the mode and a client request id that
   * makes the purchase idempotent. Cosmetics never alter game rules, dice or any gameplay outcome.
   */
  async purchase(
    userId: string,
    input: { themeId: string; mode: "permanent" | "rental"; rentalDays?: number; requestId: string }
  ): Promise<ServiceResult<{ ownership: OwnershipRecord; replayed: boolean; amountTrc: string }>> {
    if (!REQUEST_ID.test(input.requestId ?? "")) return fail(400, "BAD_REQUEST_ID", "requestId must be 8-64 URL-safe characters");
    if (!THEME_ID.test(input.themeId ?? "")) return fail(400, "BAD_THEME", "Unknown theme");
    if (input.mode !== "permanent" && input.mode !== "rental") return fail(400, "BAD_MODE", "Choose permanent or rental");
    if (!isLedgerEnabled(this.deps.ledger)) {
      return fail(503, "REAL_VALUE_DISABLED", "Theme purchases are unavailable while paid features are off. No TRC Coin was moved.");
    }
    if (await this.store.getSuspension(userId)) return fail(403, "SUSPENDED", "Your Ludo access is suspended");
    const settings = await this.deps.matches.settings();
    const theme = await this.store.getTheme(input.themeId);
    if (!theme || !theme.isActive) return fail(404, "THEME_NOT_FOUND", "Theme not found");
    if (theme.isFreeStarter) return fail(409, "FREE_THEME", "This theme is free and already yours");

    let price: number | null;
    let days: number | null = null;
    if (input.mode === "permanent") {
      price = theme.priceTrc > 0 ? theme.priceTrc : null;
    } else {
      days = Number(input.rentalDays);
      if (!settings.rentalDurationsDays.includes(days)) return fail(400, "BAD_RENTAL_DAYS", "Choose one of the offered rental durations");
      price = rentalPriceFor(theme, days);
    }
    if (price === null) return fail(409, "NOT_FOR_SALE", "This theme is not available in that mode");

    const existing = (await this.store.listOwnership(userId)).find((o) => o.themeId === theme.id && this.active(o));
    const idemKey = `ludo:theme:${userId}:${input.requestId}`;
    const prior = (await this.store.listPurchases({ userId, limit: 200 })).find((p) => p.idempotencyKey === idemKey);
    if (!prior && existing && existing.expiresAtMs === null) return fail(409, "ALREADY_OWNED", "You already own this theme permanently");

    const { purchase } = await this.store.insertPurchaseIfAbsent({
      id: randomUUID(),
      userId,
      themeId: theme.id,
      mode: input.mode,
      rentalDays: days,
      priceTrc: price,
      idempotencyKey: idemKey,
      status: "pending",
      txnId: null,
      allocation: null,
      createdAtMs: this.now(),
    });
    // A replay must not silently change what was bought.
    if (purchase.themeId !== theme.id || purchase.mode !== input.mode) {
      return fail(409, "REQUEST_ID_REUSED", "That requestId was used for a different purchase");
    }
    return this.complete(purchase, settings);
  }

  private async complete(
    purchase: PurchaseRecord,
    settings: Awaited<ReturnType<LudoMatchService["settings"]>>
  ): Promise<ServiceResult<{ ownership: OwnershipRecord; replayed: boolean; amountTrc: string }>> {
    const posted = await postThemePurchase(this.deps.ledger!, {
      purchaseId: purchase.id,
      userId: purchase.userId,
      themeId: purchase.themeId,
      amountTrc: purchase.priceTrc,
      settings,
    });
    if (!posted.ok) {
      if (posted.code === "INSUFFICIENT_FUNDS_OR_REJECTED") {
        await this.store.updatePurchase(purchase.id, { status: "failed" });
        return fail(402, posted.code, posted.reason);
      }
      return fail(posted.code === "REAL_VALUE_DISABLED" ? 503 : 502, posted.code, posted.reason);
    }
    const ownership = await this.grant(purchase);
    await this.store.updatePurchase(purchase.id, { status: "posted", txnId: posted.txnId, allocation: posted.allocation });
    return { ok: true, ownership, replayed: posted.replayed, amountTrc: posted.amountTrc };
  }

  /** Grants (or extends) ownership for a paid purchase. Idempotent per purchase id. */
  private async grant(purchase: PurchaseRecord): Promise<OwnershipRecord> {
    const theme = (await this.store.getTheme(purchase.themeId))!;
    const now = this.now();
    const current = (await this.store.listOwnership(purchase.userId)).find((o) => o.themeId === purchase.themeId);
    if (current && current.purchaseId === purchase.id) return current; // already granted by this purchase
    let expiresAtMs: number | null = null;
    if (purchase.mode === "rental") {
      const base = current && this.active(current) && current.expiresAtMs !== null ? current.expiresAtMs : now;
      expiresAtMs = base + (purchase.rentalDays ?? 0) * DAY_MS;
    }
    const record: OwnershipRecord = {
      userId: purchase.userId,
      themeId: purchase.themeId,
      source: purchase.mode === "permanent" ? "purchase" : "rental",
      acquiredAtMs: now,
      expiresAtMs,
      purchaseId: purchase.id,
    };
    await this.store.upsertOwnership(record);
    // A bundle unlocks each of its items on the same terms.
    for (const itemId of theme.bundleItems) {
      const item = await this.store.getTheme(itemId);
      if (item && !item.isFreeStarter) await this.store.upsertOwnership({ ...record, themeId: itemId });
    }
    return record;
  }

  /** Re-drives purchases that were debited but not yet granted, and expires rentals. */
  async sweep(): Promise<{ reconciled: number; expired: number }> {
    let reconciled = 0;
    let expired = 0;
    if (this.deps.ledger && isLedgerEnabled(this.deps.ledger)) {
      const settings = await this.deps.matches.settings();
      for (const p of await this.store.listPurchases({ limit: 100 })) {
        if (p.status !== "pending" || this.now() - p.createdAtMs < 60_000) continue;
        const res = await this.complete(p, settings);
        if (res.ok) reconciled += 1;
      }
    }
    return { reconciled, expired };
  }

  /** Admin: create or update a catalogue entry (validated; free starters must stay free). */
  async upsertTheme(theme: ThemeRecord): Promise<ServiceResult<{ theme: ThemeRecord }>> {
    if (!THEME_ID.test(theme.id ?? "")) return fail(400, "BAD_THEME_ID", "Theme id must be 2-40 lowercase letters, digits or underscores");
    if (!String(theme.name ?? "").trim() || theme.name.length > 60) return fail(400, "BAD_NAME", "Theme name is required (max 60 characters)");
    if (![...SLOT_KINDS, "bundle"].includes(theme.kind)) return fail(400, "BAD_KIND", "Unknown theme kind");
    if (!Number.isFinite(theme.priceTrc) || theme.priceTrc < 0 || theme.priceTrc > 100_000) return fail(400, "BAD_PRICE", "Price must be 0-100000");
    if (theme.rentalPriceTrc !== null && (!Number.isFinite(theme.rentalPriceTrc) || theme.rentalPriceTrc <= 0)) {
      return fail(400, "BAD_PRICE", "Rental price must be positive or empty");
    }
    if (theme.isFreeStarter && theme.priceTrc !== 0) return fail(400, "BAD_PRICE", "A free starter theme must cost 0");
    await this.store.upsertTheme(theme);
    return { ok: true, theme };
  }
}
