"use client";

import { useCallback, useEffect, useState } from "react";
import type { CatalogueItem } from "@/lib/ludo/theme-service";
import { Card, ErrorNote, api } from "./shared";

const KIND_LABEL: Record<string, string> = {
  board: "Boards",
  dice: "Dice",
  tokens: "Tokens",
  background: "Backgrounds",
  sfx: "Sound",
  animation: "Animations",
  bundle: "Bundles",
};

function newRequestId(): string {
  const id = globalThis.crypto?.randomUUID?.() ?? `${Date.now()}${Math.random().toString(36).slice(2)}`;
  return `th_${id.replace(/[^A-Za-z0-9]/g, "")}`.slice(0, 60);
}

function Swatches({ palette }: { palette: Record<string, string> }) {
  const colours = Object.values(palette)
    .filter((v) => typeof v === "string" && /^#[0-9a-fA-F]{3,8}$/.test(v))
    .slice(0, 6);
  if (colours.length === 0) return null;
  return (
    <span className="flex gap-1" aria-hidden>
      {colours.map((c, i) => (
        <span key={`${c}${i}`} className="h-4 w-4 rounded-full border border-white/20" style={{ background: c }} />
      ))}
    </span>
  );
}

/**
 * Themes are cosmetic and per-user: no gifting and no gameplay advantage. Prices, rental quotes and ownership all
 * come from the server; the shop below only ever asks for the signed-in player's own purchase.
 */
export function ThemesTab() {
  const [items, setItems] = useState<CatalogueItem[]>([]);
  const [purchasesEnabled, setPurchasesEnabled] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await api.themes();
    if (!r.ok) return setError(r.error);
    setItems(r.items);
    setPurchasesEnabled(r.purchasesEnabled);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const equip = async (t: CatalogueItem) => {
    setBusy(t.id);
    setError(null);
    const r = await api.equipTheme(t.id);
    setBusy(null);
    if (!r.ok) return setError(r.error);
    setNote(`${t.name} equipped.`);
    void load();
  };

  const buy = async (t: CatalogueItem, mode: "permanent" | "rental", rentalDays?: number) => {
    setBusy(t.id);
    setError(null);
    const r = await api.purchaseTheme({ themeId: t.id, mode, rentalDays, requestId: newRequestId() });
    setBusy(null);
    if (!r.ok) return setError(r.error);
    setNote(mode === "rental" ? `${t.name} rented.` : `${t.name} unlocked.`);
    void load();
  };

  const kinds = Array.from(new Set(items.map((i) => i.kind)));

  return (
    <div className="space-y-5">
      <Card>
        <p className="text-sm text-[var(--trc-ink-muted)]">
          Themes change how Ludo looks for you. Everyone at the table sees your equipped tokens and dice, but themes never change the rules or the dice.
          {purchasesEnabled ? " Purchases use your TRC Coin balance." : " Purchases are switched off on this server, so only free starter themes and anything you already own are available."}
        </p>
        <p className="text-xs text-[var(--trc-ink-muted)]">Themes cannot be gifted. Rentals return to the starter theme when they expire.</p>
        <ErrorNote message={error} />
        {note ? <p className="text-sm text-emerald-300">{note}</p> : null}
      </Card>
      {kinds.map((kind) => (
        <Card key={kind} title={KIND_LABEL[kind] ?? kind}>
          <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {items
              .filter((i) => i.kind === kind)
              .map((t) => (
                <li key={t.id} className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-3 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-bold">{t.name}</p>
                      <p className="text-xs text-[var(--trc-ink-muted)]">{t.description}</p>
                    </div>
                    <Swatches palette={t.palette} />
                  </div>
                  <p className="text-xs text-[var(--trc-ink-muted)]">
                    {t.ownership === "starter" ? "Free starter" : t.ownership === "permanent" ? "Owned" : t.ownership === "rental" && t.rentalExpiresAtMs ? `Rented until ${new Date(t.rentalExpiresAtMs).toLocaleDateString()}` : `${t.priceTrc} TRC`}
                    {t.seasonTag ? ` · ${t.seasonTag}` : ""}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {t.owned ? (
                      <button type="button" className="trc-btn-primary min-h-9 rounded-xl px-3 text-xs font-bold" disabled={t.equipped || busy === t.id} onClick={() => equip(t)}>
                        {t.equipped ? "Equipped" : "Equip"}
                      </button>
                    ) : (
                      <>
                        <button type="button" className="trc-gold-btn min-h-9 rounded-xl px-3 text-xs font-bold disabled:opacity-40" disabled={!purchasesEnabled || busy === t.id} onClick={() => buy(t, "permanent")}>
                          Unlock {t.priceTrc} TRC
                        </button>
                        {t.rentalOptions.map((o) => (
                          <button key={o.days} type="button" className="trc-btn-quiet min-h-9 rounded-xl px-3 text-xs disabled:opacity-40" disabled={!purchasesEnabled || busy === t.id} onClick={() => buy(t, "rental", o.days)}>
                            Rent {o.days}d · {o.priceTrc} TRC
                          </button>
                        ))}
                      </>
                    )}
                  </div>
                </li>
              ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}
