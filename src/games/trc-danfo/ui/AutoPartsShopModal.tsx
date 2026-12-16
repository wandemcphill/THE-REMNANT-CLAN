/**
 * TRC Danfo — Physical 3D Lagos Automobile Spare Parts & Upgrades Shop
 *
 * Authentic Ladipo / Ojota / Marina commercial spare parts depot where drivers buy:
 * 1. Carryable roadside spare parts & boot kits (SAE-40 Oil, Spark Plugs, Spare Tyre, Brake Pads, 10L Fuel Jerrycan)
 * 2. Permanent performance & durability vehicle upgrades (Tropical Radiator, Eco Injector, Reinforced Suspension, Air Brakes, Aux Fuel Tank)
 */

import React, { useState } from 'react';
import { Cog, CheckCircle2, MapPin, Navigation, Package, Wrench, X } from 'lucide-react';
import type {
  AutoPartsShopData,
  EconomyState,
  OwnedVehicle,
  SparePartItemId,
  SparePartsInventory,
  VehicleUpgradeId,
} from '../types';
import { AUTO_PARTS_SHOPS, DISTRICT_LABELS, VEHICLE_SPECS } from '../game/config/gameData';
import {
  getShopItemPrice,
  sortPartsShopsByDistance,
  SPARE_PARTS_CATALOG,
  VEHICLE_UPGRADES_CATALOG,
} from '../game/maintenance/autoPartsService';

interface AutoPartsShopModalProps {
  shopId: string | null;
  economy: EconomyState;
  activeVehicle: OwnedVehicle | null;
  sparePartsInventory: SparePartsInventory;
  playerX: number;
  playerZ: number;
  onClose: () => void;
  onBuySparePart: (partId: SparePartItemId, priceNaira: number, shop: AutoPartsShopData) => void;
  onUseBootPart: (partId: SparePartItemId) => void;
  onBuyAndInstallUpgrade: (
    upgradeId: VehicleUpgradeId,
    priceNaira: number,
    shop: AutoPartsShopData,
  ) => void;
  onSetGpsToShop: (shop: AutoPartsShopData) => void;
  onVisitShop: (shop: AutoPartsShopData) => void;
  allowInstantVisit?: boolean;
}

export const AutoPartsShopModal: React.FC<AutoPartsShopModalProps> = ({
  shopId,
  economy,
  activeVehicle,
  sparePartsInventory,
  playerX,
  playerZ,
  onClose,
  onBuySparePart,
  onUseBootPart,
  onBuyAndInstallUpgrade,
  onSetGpsToShop,
  onVisitShop,
  allowInstantVisit = true,
}) => {
  const [tab, setTab] = useState<'consumables' | 'upgrades'>('consumables');

  const sortedShops = sortPartsShopsByDistance(playerX, playerZ, AUTO_PARTS_SHOPS);
  const currentShop =
    (shopId ? AUTO_PARTS_SHOPS.find((s) => s.id === shopId) : null) || sortedShops[0].shop;

  const totalFunds = economy.currentDayCash + economy.bankedSavings;
  const installedSet = new Set(activeVehicle?.installedUpgrades || []);

  return (
    <div
      className="absolute inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(8, 10, 14, 0.80)' }}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] rounded border border-white/15 shadow-2xl overflow-hidden text-neutral-100 flex flex-col"
        style={{ backgroundColor: '#121815' }}
      >
        {/* HEADER */}
        <div
          className="px-5 py-3.5 border-b border-white/10 flex items-start justify-between gap-4"
          style={{ backgroundColor: '#0e2017' }}
        >
          <div>
            <div className="flex items-center gap-2">
              <Cog className="w-5 h-5 text-emerald-400" />
              <h2 className="font-display text-2xl font-extrabold uppercase tracking-wide text-white leading-none">
                {currentShop.name}
              </h2>
            </div>
            <p className="mt-1 text-xs text-emerald-200/80">
              {currentShop.ownerName} · {DISTRICT_LABELS[currentShop.district]} · {currentShop.specialty} ·
              Pricing x{currentShop.priceMultiplier.toFixed(2)}
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right font-mono-num text-xs">
              <div className="text-neutral-400 text-[10px] uppercase">Available Funds</div>
              <div className="text-emerald-400 font-bold text-sm">
                ₦{totalFunds.toLocaleString()}
              </div>
            </div>
            <button
              type="button"
              aria-label="Close Automobile Parts Shop"
              onClick={onClose}
              className="w-8 h-8 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200 flex items-center justify-center cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* TABS */}
        <div className="px-5 pt-2 bg-neutral-900/80 border-b border-white/10 flex items-center justify-between gap-3 text-xs font-semibold">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setTab('consumables')}
              className={`px-3.5 py-2 border-b-2 cursor-pointer transition-colors flex items-center gap-1.5 ${
                tab === 'consumables'
                  ? 'border-emerald-400 text-emerald-300'
                  : 'border-transparent text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <Package className="w-3.5 h-3.5" />
              <span>Spare Parts & Boot Kits ({SPARE_PARTS_CATALOG.length})</span>
            </button>
            <button
              type="button"
              onClick={() => setTab('upgrades')}
              className={`px-3.5 py-2 border-b-2 cursor-pointer transition-colors flex items-center gap-1.5 ${
                tab === 'upgrades'
                  ? 'border-emerald-400 text-emerald-300'
                  : 'border-transparent text-neutral-400 hover:text-neutral-200'
              }`}
            >
              <Wrench className="w-3.5 h-3.5" />
              <span>
                Permanent Vehicle Upgrades ({installedSet.size}/{VEHICLE_UPGRADES_CATALOG.length})
              </span>
            </button>
          </div>

          {activeVehicle && (
            <span className="text-[11px] font-mono-num text-neutral-400 hidden sm:inline">
              Active: {VEHICLE_SPECS[activeVehicle.classId].name} ({activeVehicle.plateNumber})
            </span>
          )}
        </div>

        {/* BODY */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {tab === 'consumables' && (
            <div className="space-y-2.5">
              <p className="text-xs text-neutral-400">
                Stock your vehicle boot with essential Lagos commercial spare parts and fuel reserves. Use
                them anytime on the roadside without mechanic callout charges.
              </p>

              {SPARE_PARTS_CATALOG.map((item) => {
                const price = getShopItemPrice(item.basePriceNaira, currentShop.priceMultiplier);
                const ownedQty = sparePartsInventory[item.id] || 0;
                const affordable = totalFunds >= price;

                return (
                  <div
                    key={item.id}
                    className="p-3.5 rounded bg-neutral-900 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-center gap-2 text-sm font-bold text-white">
                        <span>{item.name}</span>
                        <span className="text-xs font-mono-num text-emerald-400 font-semibold">
                          · {item.effectSummary}
                        </span>
                      </div>
                      <p className="text-xs text-neutral-400 mt-0.5">{item.description}</p>
                    </div>
                    <div className="flex items-center gap-2.5 shrink-0 font-mono-num">
                      <div className="text-right mr-1">
                        <div className="text-sm font-bold text-[#f4b806]">
                          ₦{price.toLocaleString()}
                        </div>
                        <div className="text-[10px] text-neutral-400">In Boot: {ownedQty}</div>
                      </div>
                      <button
                        type="button"
                        disabled={!affordable}
                        onClick={() => onBuySparePart(item.id, price, currentShop)}
                        className="px-3.5 py-2 rounded bg-emerald-600 hover:bg-emerald-500 disabled:bg-neutral-800 disabled:text-neutral-500 text-white text-xs font-bold cursor-pointer transition-colors"
                      >
                        Buy +1
                      </button>
                      {ownedQty > 0 && activeVehicle && (
                        <button
                          type="button"
                          onClick={() => onUseBootPart(item.id)}
                          className="px-3 py-2 rounded bg-neutral-800 hover:bg-[#f4b806] hover:text-neutral-950 text-neutral-100 text-xs font-bold cursor-pointer transition-colors"
                        >
                          Use Now
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'upgrades' && (
            <div className="space-y-2.5">
              {!activeVehicle ? (
                <div className="p-4 rounded bg-neutral-900 border border-white/10 text-xs text-amber-300">
                  Purchase a commercial vehicle at the Automobile Shop [G] first before fitting permanent
                  hardware upgrades.
                </div>
              ) : (
                <>
                  <p className="text-xs text-neutral-400">
                    Permanent mechanical upgrades are fitted onto{' '}
                    <strong className="text-neutral-100">
                      {VEHICLE_SPECS[activeVehicle.classId].name} ({activeVehicle.plateNumber})
                    </strong>{' '}
                    and directly improve fuel economy, tank capacity, cooling, and road wear resistance.
                  </p>
                  {VEHICLE_UPGRADES_CATALOG.map((upg) => {
                    const price = getShopItemPrice(upg.basePriceNaira, currentShop.priceMultiplier);
                    const isInstalled = installedSet.has(upg.id);
                    const affordable = totalFunds >= price;

                    return (
                      <div
                        key={upg.id}
                        className="p-3.5 rounded bg-neutral-900 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div>
                          <div className="flex items-center gap-2 text-sm font-bold text-white">
                            <span>{upg.name}</span>
                            <span className="text-xs font-mono-num text-emerald-400 font-semibold">
                              · {upg.effectSummary}
                            </span>
                          </div>
                          <p className="text-xs text-neutral-400 mt-0.5">{upg.description}</p>
                        </div>
                        <div className="flex items-center gap-3 shrink-0 font-mono-num">
                          <div className="text-sm font-bold text-[#f4b806]">
                            ₦{price.toLocaleString()}
                          </div>
                          {isInstalled ? (
                            <span className="px-3 py-2 rounded bg-emerald-950 border border-emerald-500/40 text-emerald-300 text-xs font-bold flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Installed
                            </span>
                          ) : (
                            <button
                              type="button"
                              disabled={!affordable}
                              onClick={() => onBuyAndInstallUpgrade(upg.id, price, currentShop)}
                              className="px-4 py-2 rounded bg-[#f4b806] hover:bg-[#ffca28] disabled:bg-neutral-800 disabled:text-neutral-500 text-neutral-950 text-xs font-bold cursor-pointer transition-colors"
                            >
                              {affordable ? 'Buy & Fit' : 'Low Funds'}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </>
              )}
            </div>
          )}

          {/* PARTS SHOP LOCATIONS DIRECTORY */}
          <div className="pt-3 border-t border-white/10">
            <div className="text-[11px] uppercase tracking-wider font-bold text-neutral-400 mb-2 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-emerald-400" />
              Lagos Automobile Parts Shops (3 Depots)
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 text-xs">
              {sortedShops.map((entry) => (
                <div
                  key={entry.shop.id}
                  className="p-3 rounded bg-neutral-900 border border-white/10 flex flex-col justify-between gap-2"
                >
                  <div>
                    <div className="font-semibold text-neutral-100">{entry.shop.name}</div>
                    <div className="text-neutral-400 font-mono-num mt-0.5">
                      {DISTRICT_LABELS[entry.shop.district]} · {entry.distanceM}m · x
                      {entry.shop.priceMultiplier.toFixed(2)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSetGpsToShop(entry.shop)}
                      className="flex-1 py-1.5 rounded bg-neutral-800 hover:bg-neutral-700 text-neutral-200 font-semibold flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Navigation className="w-3 h-3" /> GPS
                    </button>
                    {allowInstantVisit && (
                    <button
                      type="button"
                      onClick={() => onVisitShop(entry.shop)}
                      className="flex-1 py-1.5 rounded bg-emerald-700 hover:bg-emerald-600 text-white font-semibold cursor-pointer"
                    >
                      Visit Shop
                    </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
