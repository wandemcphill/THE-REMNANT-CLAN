import React from 'react';
import { X } from 'lucide-react';
import {
  CITY_CATALOGUE,
  JAPA_ASSET_MANIFEST,
  JAPA_COMPATIBILITY_MANIFEST,
} from '../contracts/cityCatalogue';
import { CityId, JapaInteractionEvent } from '../contracts/types';

interface PauseModalProps {
  cityName: string;
  districtName: string;
  playerName: string;
  recentEvents: JapaInteractionEvent[];
  onResume: () => void;
  onSave: () => void;
  onOpenTravel: () => void;
  onResetPosition: () => void;
  onReturnToTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  cityName,
  districtName,
  playerName,
  recentEvents,
  onResume,
  onSave,
  onOpenTravel,
  onResetPosition,
  onReturnToTitle,
}) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Simulation paused"
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(8, 10, 14, 0.78)' }}
    >
      <div
        className="w-full max-w-md rounded-lg border border-white/15 p-6 text-[#f2efe8]"
        style={{ backgroundColor: '#12161e' }}
      >
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight">Paused</h2>
            <p className="text-xs text-[#a9a498] mt-1">
              {playerName} · {cityName} · {districtName}
            </p>
          </div>
          <button
            type="button"
            aria-label="Resume game"
            onClick={onResume}
            className="w-8 h-8 rounded border border-white/12 flex items-center justify-center text-[#c7c2b6] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-col gap-2.5 mb-6">
          <button
            type="button"
            onClick={onResume}
            className="w-full py-2.5 px-4 rounded-md bg-[#d99b43] hover:bg-[#e5aa53] text-[#111317] font-display font-semibold text-sm cursor-pointer"
          >
            Resume World
          </button>
          <button
            type="button"
            onClick={onOpenTravel}
            className="w-full py-2.5 px-4 rounded-md border border-white/15 bg-[#191f2a] hover:border-white/35 text-sm font-medium cursor-pointer"
          >
            Travel to Another City
          </button>
          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={onSave}
              className="py-2.5 px-4 rounded-md border border-white/15 bg-[#191f2a] hover:border-white/35 text-sm cursor-pointer"
            >
              Save Progress
            </button>
            <button
              type="button"
              onClick={onResetPosition}
              className="py-2.5 px-4 rounded-md border border-white/15 bg-[#191f2a] hover:border-white/35 text-sm cursor-pointer"
            >
              Reset Position
            </button>
          </div>
          <button
            type="button"
            onClick={onReturnToTitle}
            className="w-full py-2 px-4 rounded-md text-xs text-[#b5b0a4] hover:text-white cursor-pointer"
          >
            Return to City Roster Title Screen
          </button>
        </div>

        {/* TRC Contract & Recent Authoritative Interaction Log */}
        <div className="pt-4 border-t border-white/10 text-xs text-[#9c978c]">
          <div className="flex items-center justify-between mb-2">
            <span className="font-medium text-[#d4cfc3]">Recent Interactions (Dev Local Adapter)</span>
            <span className="font-mono-num">{recentEvents.length} logged</span>
          </div>
          {recentEvents.length === 0 ? (
            <p className="text-[#878278]">Interact with doors, furniture, vehicles, or inhabitants to emit typed events.</p>
          ) : (
            <ul className="space-y-1 max-h-24 overflow-y-auto">
              {recentEvents.slice(0, 4).map((ev) => (
                <li key={ev.eventId} className="truncate text-[#bcb7ab]">
                  {ev.note}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};

interface TravelModalProps {
  currentCityId: CityId;
  onSelectCity: (cityId: CityId) => void;
  onClose: () => void;
}

export const TravelModal: React.FC<TravelModalProps> = ({
  currentCityId,
  onSelectCity,
  onClose,
}) => {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Multi-city travel roster"
      className="fixed inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(8, 10, 14, 0.8)' }}
    >
      <div
        className="w-full max-w-2xl rounded-lg border border-white/15 p-6 text-[#f2efe8] max-h-[88vh] overflow-y-auto"
        style={{ backgroundColor: '#12161e' }}
      >
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-tight">Multi-City Transit</h2>
            <p className="text-xs text-[#a9a498] mt-1">
              Travel preserves your TRC-linked character identity and streams the destination district cleanly.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close city travel modal"
            onClick={onClose}
            className="w-8 h-8 rounded border border-white/12 flex items-center justify-center text-[#c7c2b6] hover:text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
          {CITY_CATALOGUE.map((city) => {
            const available = city.availability === 'available';
            const isCurrent = city.cityId === currentCityId;
            return (
              <div
                key={city.cityId}
                className={`p-4 rounded-md border ${
                  isCurrent
                    ? 'border-[#d99b43] bg-[#1e1a13]'
                    : available
                      ? 'border-white/12 bg-[#171c25]'
                      : 'border-white/8 bg-[#14171f] opacity-65'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <h3 className="font-display font-semibold text-base text-[#f6f3ec]">
                    {city.displayName}
                  </h3>
                  <span className="text-xs font-mono-num text-[#a8a397]">
                    {city.countryName} · {city.timezoneLabel}
                  </span>
                </div>
                <div className="text-xs text-[#d99b43] mt-0.5">{city.districtName}</div>
                <p className="text-xs text-[#b5b0a4] mt-2 leading-relaxed">{city.summary}</p>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#9c978c] font-mono-num">
                    {available
                      ? `${city.buildings.length} Interiors · ${city.vehicles.length} Vehicles`
                      : 'District bundle pending'}
                  </span>
                  <button
                    type="button"
                    disabled={!available || isCurrent}
                    onClick={() => onSelectCity(city.cityId)}
                    className={`px-3.5 py-1.5 rounded text-xs font-semibold whitespace-nowrap ${
                      isCurrent
                        ? 'bg-white/10 text-[#cfc9bc] cursor-default'
                        : available
                          ? 'bg-[#d99b43] hover:bg-[#e5aa53] text-[#111317] cursor-pointer'
                          : 'bg-white/5 text-[#7c8089] cursor-not-allowed'
                    }`}
                  >
                    {isCurrent ? 'Current City' : available ? `Travel to ${city.displayName}` : 'Unavailable'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        {/* Concise TRC Module & Asset Manifest Summary */}
        <div className="pt-4 border-t border-white/10 text-xs text-[#9c978c] flex flex-wrap items-center justify-between gap-2">
          <span>
            Module {JAPA_COMPATIBILITY_MANIFEST.moduleVersion} · {JAPA_ASSET_MANIFEST.filter((a) => a.status === 'active_runtime').length} active runtime asset templates
          </span>
          <span>Economy strictly isolated from TRC Wallet</span>
        </div>
      </div>
    </div>
  );
};
