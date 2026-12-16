import React, { useMemo, useState } from 'react';
import {
  Building2,
  Compass,
  HeartHandshake,
  Plane,
  Store,
  Wrench,
  X,
} from 'lucide-react';
import {
  JURISDICTION_PROFILES,
  listPropertiesForCity,
  listVenturesForCity,
  REMITTANCE_CHANNELS,
  VenturesState,
} from '@/lib/japa/phase7';
import { CityId, Phase7HubTab } from '../contracts/types';

interface VenturesPanelProps {
  open: boolean;
  activeTab: Phase7HubTab;
  onChangeTab: (tab: Phase7HubTab) => void;
  onClose: () => void;
  cityId: CityId;
  cityName: string;
  venturesState: VenturesState;
  careerStanding: number;
  credentialCount: number;
  favorBalance: number;
  onLeaseProperty: (propertyId: string) => void;
  onAcquireProperty: (propertyId: string) => void;
  onMaintainProperty: (propertyId: string) => void;
  onLaunchVenture: (ventureId: string) => void;
  onRunVentureCycle: (ventureId: string) => void;
  onHireStaff: (ventureId: string) => void;
  onApplyPermit: (targetCityId: CityId) => void;
  onRelocateCity: (targetCityId: CityId) => void;
  onSendRemittance: (channelId: string, recipientLabel: string, note: string) => void;
}

const PLAYABLE_CITIES: CityId[] = ['lagos', 'london', 'atlanta'];

export const VenturesPanel: React.FC<VenturesPanelProps> = ({
  open,
  activeTab,
  onChangeTab,
  onClose,
  cityId,
  cityName,
  venturesState,
  careerStanding,
  credentialCount,
  favorBalance,
  onLeaseProperty,
  onAcquireProperty,
  onMaintainProperty,
  onLaunchVenture,
  onRunVentureCycle,
  onHireStaff,
  onApplyPermit,
  onRelocateCity,
  onSendRemittance,
}) => {
  const [recipientLabel, setRecipientLabel] = useState('Family Household');
  const [remitNote, setRemitNote] = useState('Sending steady warmth from the corridor.');

  const cityProperties = useMemo(() => listPropertiesForCity(cityId), [cityId]);
  const cityVentures = useMemo(() => listVenturesForCity(cityId), [cityId]);

  if (!open) return null;

  const tabs: { id: Phase7HubTab; label: string; icon: React.ReactNode }[] = [
    { id: 'properties', label: 'Property Board', icon: <Building2 className="h-3.5 w-3.5" /> },
    { id: 'ventures', label: 'Ventures', icon: <Store className="h-3.5 w-3.5" /> },
    { id: 'migration', label: 'Travel Terminal', icon: <Plane className="h-3.5 w-3.5" /> },
    { id: 'remittances', label: 'Remittances', icon: <HeartHandshake className="h-3.5 w-3.5" /> },
  ];

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/55 p-3 sm:p-5 pointer-events-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Property, Ventures & Migration Terminal"
    >
      <div className="flex max-h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-white/15 bg-[#0d1016]/96 text-[#f3f1eb] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-3.5">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#d99b43]">
              Phase 7 · {cityName} District
            </p>
            <h2 className="font-display text-lg font-bold tracking-tight text-white">
              Property, Ventures &amp; Migration Terminal
            </h2>
          </div>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onClose();
            }}
            aria-label="Close Ventures Hub"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/15 bg-white/5 text-white/80 hover:bg-white/12 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Soft Standing & Cross-Phase Context Strip (zero TRC Coin / wallet) */}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-white/10 bg-[#12161f] px-5 py-2.5 text-xs text-white/80">
          <span>
            Venture Equity:{' '}
            <strong className="font-mono-num text-[#e6b365]">{venturesState.ventureEquity}</strong>
          </span>
          <span className="text-white/25">·</span>
          <span>
            Support Units:{' '}
            <strong className="font-mono-num text-emerald-300">{venturesState.supportUnits}</strong>
          </span>
          <span className="text-white/25">·</span>
          <span>
            Career Standing:{' '}
            <strong className="font-mono-num text-white">{careerStanding}</strong>
          </span>
          <span className="text-white/25">·</span>
          <span>
            Favor: <strong className="font-mono-num text-white">{favorBalance}</strong>
          </span>
          <span className="text-white/25">·</span>
          <span>
            Credentials: <strong className="font-mono-num text-white">{credentialCount}</strong>
          </span>
        </div>

        {/* Tabs */}
        <div className="flex flex-wrap gap-1 border-b border-white/10 px-4 py-2 bg-[#0f131b]">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onChangeTab(t.id);
              }}
              className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                activeTab === t.id
                  ? 'bg-[#d99b43] text-[#111419]'
                  : 'text-white/75 hover:bg-white/10 hover:text-white'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {activeTab === 'properties' && (
            <div className="space-y-4">
              {venturesState.properties.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-white/60">
                    Your Held Residences &amp; Studios ({venturesState.properties.length})
                  </h3>
                  <div className="grid gap-2.5 sm:grid-cols-2">
                    {venturesState.properties.map((held) => (
                      <div
                        key={held.propertyId}
                        className="rounded-lg border border-emerald-400/25 bg-emerald-950/20 p-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-white">{held.name}</p>
                            <p className="text-[11px] text-white/65">
                              {held.districtLabel} · {held.tenure === 'owned' ? 'Owned Deed' : 'Active Lease'}
                            </p>
                          </div>
                          <span className="font-mono-num text-xs font-semibold text-emerald-300">
                            {held.condition}%
                          </span>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={(e) => {
                              e.currentTarget.blur();
                              onMaintainProperty(held.propertyId);
                            }}
                            className="inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/8 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-white/15"
                          >
                            <Wrench className="h-3 w-3" />
                            Maintain (-2 Equity)
                          </button>
                          {held.tenure === 'leased' && held.cityId === cityId && (
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={(e) => {
                                e.currentTarget.blur();
                                onAcquireProperty(held.propertyId);
                              }}
                              className="rounded-md bg-[#d99b43] px-2.5 py-1.5 text-xs font-semibold text-[#111419] hover:bg-[#e5ad5b]"
                            >
                              Upgrade to Deed
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-white/60">
                  {cityName} Property Board Listings
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {cityProperties.map((prop) => {
                    const held = venturesState.properties.find((p) => p.propertyId === prop.propertyId);
                    const standingOk = careerStanding >= prop.minCareerStanding;
                    const favorOk = favorBalance >= prop.minFavorBalance;
                    return (
                      <div
                        key={prop.propertyId}
                        className="flex flex-col justify-between rounded-lg border border-white/12 bg-[#141923] p-3.5"
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-semibold text-white">{prop.name}</p>
                            <span className="font-mono-num text-[11px] text-[#e6b365]">
                              Comfort {prop.comfortRating}
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-white/65">{prop.description}</p>
                          <p className="mt-2 text-[11px] text-white/55">
                            Requires Standing {prop.minCareerStanding}+ ({standingOk ? 'OK' : 'Need more'}) · Favor{' '}
                            {prop.minFavorBalance}+ ({favorOk ? 'OK' : 'Need more'})
                          </p>
                        </div>
                        <div className="mt-3 flex flex-wrap gap-2">
                          <button
                            type="button"
                            tabIndex={-1}
                            disabled={Boolean(held)}
                            onClick={(e) => {
                              e.currentTarget.blur();
                              onLeaseProperty(prop.propertyId);
                            }}
                            className="rounded-md bg-[#d99b43] px-3 py-1.5 text-xs font-semibold text-[#111419] hover:bg-[#e5ad5b] disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            {held ? `Held (${held.tenure})` : `Sign Lease (${prop.leaseEquityCost} Equity)`}
                          </button>
                          {!held && (
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={(e) => {
                                e.currentTarget.blur();
                                onAcquireProperty(prop.propertyId);
                              }}
                              className="rounded-md border border-white/15 bg-white/8 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/15"
                            >
                              Acquire ({prop.acquireEquityCost} Equity)
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'ventures' && (
            <div className="space-y-4">
              {venturesState.ventures.length > 0 && (
                <div className="space-y-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-white/60">
                    Active Ventures ({venturesState.ventures.length})
                  </h3>
                  <div className="space-y-2.5">
                    {venturesState.ventures.map((v) => (
                      <div
                        key={v.ventureId}
                        className="rounded-lg border border-[#d99b43]/30 bg-[#171b24] p-3.5"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="text-sm font-semibold text-white">{v.name}</p>
                            <p className="text-[11px] text-white/65">
                              {v.cityId.toUpperCase()} · Standing {v.standing}/100 · Team {v.staffCount} · Cycles{' '}
                              {v.cyclesCompleted}
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={(e) => {
                                e.currentTarget.blur();
                                onRunVentureCycle(v.ventureId);
                              }}
                              className="rounded-md bg-[#d99b43] px-3 py-1.5 text-xs font-semibold text-[#111419] hover:bg-[#e5ad5b]"
                            >
                              Run Cycle
                            </button>
                            <button
                              type="button"
                              tabIndex={-1}
                              onClick={(e) => {
                                e.currentTarget.blur();
                                onHireStaff(v.ventureId);
                              }}
                              className="rounded-md border border-white/15 bg-white/8 px-3 py-1.5 text-xs font-medium text-white hover:bg-white/15"
                            >
                              Hire Staff (-4 Equity)
                            </button>
                          </div>
                        </div>
                        <p className="mt-2 text-xs text-white/70">Milestone: {v.activeMilestone}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="space-y-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-white/60">
                  {cityName} Venture Blueprints
                </h3>
                <div className="grid gap-3 sm:grid-cols-2">
                  {cityVentures.map((vb) => {
                    const alreadyLaunched = venturesState.ventures.some((v) => v.ventureId === vb.ventureId);
                    return (
                      <div
                        key={vb.ventureId}
                        className="flex flex-col justify-between rounded-lg border border-white/12 bg-[#141923] p-3.5"
                      >
                        <div>
                          <p className="text-sm font-semibold text-white">{vb.name}</p>
                          <p className="mt-1 text-xs text-white/65">{vb.description}</p>
                          <p className="mt-2 text-[11px] text-white/55">
                            Yield/Cycle: +{vb.cycleEquityYield} Equity · +{vb.cycleSupportYield} Support Units ·
                            Standing {vb.minCareerStanding}+ · Favor {vb.minFavorBalance}+
                          </p>
                        </div>
                        <div className="mt-3">
                          <button
                            type="button"
                            tabIndex={-1}
                            disabled={alreadyLaunched}
                            onClick={(e) => {
                              e.currentTarget.blur();
                              onLaunchVenture(vb.ventureId);
                            }}
                            className="rounded-md bg-[#d99b43] px-3 py-1.5 text-xs font-semibold text-[#111419] hover:bg-[#e5ad5b] disabled:cursor-not-allowed disabled:opacity-45"
                          >
                            {alreadyLaunched ? 'Operating' : `Launch Venture (${vb.launchEquityCost} Equity)`}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'migration' && (
            <div className="space-y-3">
              <p className="rounded-lg border border-white/10 bg-[#121720] px-3.5 py-2 text-xs text-white/70">
                <Compass className="mr-1.5 inline h-3.5 w-3.5 text-[#d99b43]" />
                Jurisdiction rules are data-driven simulation tracks for gameplay only — never real-world legal
                or immigration advice. Current Home Base:{' '}
                <strong className="text-white">{venturesState.homeCityId.toUpperCase()}</strong>.
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                {PLAYABLE_CITIES.map((cid) => {
                  const rule = JURISDICTION_PROFILES[cid];
                  const approved = venturesState.permits.some(
                    (p) => p.targetCityId === cid && p.status === 'approved',
                  );
                  const isHome = venturesState.homeCityId === cid;
                  return (
                    <div
                      key={cid}
                      className="flex flex-col justify-between rounded-lg border border-white/12 bg-[#141923] p-3.5"
                    >
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#d99b43]">
                          {rule.regionLabel}
                        </p>
                        <p className="mt-0.5 text-sm font-semibold text-white">{rule.jurisdictionName}</p>
                        <p className="mt-1 text-xs text-white/75">{rule.permitTrackName}</p>
                        <p className="mt-1.5 text-[11px] text-white/60">{rule.summary}</p>
                        <p className="mt-2 text-[11px] text-white/55">
                          Standing {rule.minCareerStanding}+ · Favor {rule.minFavorBalance}+ · Filing{' '}
                          {rule.filingEquityCost} Equity
                        </p>
                      </div>
                      <div className="mt-3 flex flex-col gap-2">
                        {!approved ? (
                          <button
                            type="button"
                            tabIndex={-1}
                            onClick={(e) => {
                              e.currentTarget.blur();
                              onApplyPermit(cid);
                            }}
                            className="rounded-md bg-[#d99b43] px-3 py-1.5 text-xs font-semibold text-[#111419] hover:bg-[#e5ad5b]"
                          >
                            Apply for Permit
                          </button>
                        ) : (
                          <button
                            type="button"
                            tabIndex={-1}
                            disabled={isHome}
                            onClick={(e) => {
                              e.currentTarget.blur();
                              onRelocateCity(cid);
                            }}
                            className="rounded-md border border-emerald-400/35 bg-emerald-950/35 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-900/45 disabled:opacity-55"
                          >
                            {isHome ? 'Current Home Base' : `Relocate to ${cid.toUpperCase()}`}
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeTab === 'remittances' && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-xs text-white/70">
                  Recipient / Household Label
                  <input
                    type="text"
                    value={recipientLabel}
                    onChange={(e) => setRecipientLabel(e.target.value)}
                    maxLength={48}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#12161f] px-3 py-2 text-xs text-white focus:border-[#d99b43] focus:outline-none"
                  />
                </label>
                <label className="block text-xs text-white/70">
                  Warm Note
                  <input
                    type="text"
                    value={remitNote}
                    onChange={(e) => setRemitNote(e.target.value)}
                    maxLength={120}
                    className="mt-1 w-full rounded-lg border border-white/15 bg-[#12161f] px-3 py-2 text-xs text-white focus:border-[#d99b43] focus:outline-none"
                  />
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                {REMITTANCE_CHANNELS.map((ch) => (
                  <div
                    key={ch.channelId}
                    className="flex flex-col justify-between rounded-lg border border-white/12 bg-[#141923] p-3.5"
                  >
                    <div>
                      <p className="text-sm font-semibold text-white">{ch.label}</p>
                      <p className="mt-1 text-xs text-white/65">{ch.description}</p>
                    </div>
                    <button
                      type="button"
                      tabIndex={-1}
                      onClick={(e) => {
                        e.currentTarget.blur();
                        onSendRemittance(ch.channelId, recipientLabel, remitNote);
                      }}
                      className="mt-3 rounded-md bg-[#d99b43] px-3 py-1.5 text-xs font-semibold text-[#111419] hover:bg-[#e5ad5b]"
                    >
                      Send ({ch.supportUnitsCost} Support Units)
                    </button>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-white/60">
                  Soft Venture &amp; Remittance Ledger ({venturesState.ledger.length})
                </h3>
                <div className="max-h-40 space-y-1.5 overflow-y-auto rounded-lg border border-white/10 bg-[#11151d] p-3">
                  {venturesState.ledger.slice(0, 12).map((entry) => (
                    <div
                      key={entry.entryId}
                      className="flex items-center justify-between gap-2 border-b border-white/5 pb-1.5 text-xs last:border-b-0 last:pb-0"
                    >
                      <span className="text-white/80">{entry.summary}</span>
                      <span className="shrink-0 font-mono-num text-[11px] text-[#e6b365]">
                        Eq {entry.resultingEquity} · Sup {entry.resultingSupportUnits}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
