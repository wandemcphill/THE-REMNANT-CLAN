import React from 'react';
import { CITY_CATALOGUE } from '../contracts/cityCatalogue';
import { CityId } from '../contracts/types';

interface TitleScreenProps {
  selectedCityId: CityId;
  playerName: string;
  trcDisplayName: string;
  hasSavedState: boolean;
  onSelectCity: (cityId: CityId) => void;
  onStart: () => void;
}

export const TitleScreen: React.FC<TitleScreenProps> = ({
  selectedCityId,
  playerName,
  trcDisplayName,
  hasSavedState,
  onSelectCity,
  onStart,
}) => {
  const activeCity = CITY_CATALOGUE.find((c) => c.cityId === selectedCityId) ?? CITY_CATALOGUE[0];

  return (
    <div
      className="fixed inset-0 z-20 flex flex-col justify-between pointer-events-none"
      style={{
        background:
          'linear-gradient(95deg, rgba(11,14,19,0.92) 0%, rgba(11,14,19,0.72) 38%, rgba(11,14,19,0.12) 72%, rgba(11,14,19,0.05) 100%)',
      }}
    >
      {/* Top quiet TRC host alignment line */}
      <div className="px-8 pt-6 flex items-center justify-between text-xs text-[#e3dfd4] hud-text-shadow">
        <div className="flex items-center gap-2 tracking-wide">
          <span>The Remnant Clan</span>
          <span aria-hidden="true">·</span>
          <span>JAPA World Module</span>
        </div>
        <div className="hidden sm:flex items-center gap-2 text-[#e3dfd4]">
          <span>{trcDisplayName}</span>
          <span aria-hidden="true">·</span>
          <span>{playerName}</span>
        </div>
      </div>

      {/* Left-third hero lockup & multi-city starting selector */}
      <div className="px-8 sm:px-12 max-w-[460px] pointer-events-auto">
        {/* Bespoke inline SVG architectural title lockup */}
        <svg
          viewBox="0 0 320 84"
          className="w-64 sm:w-72 h-auto mb-3"
          role="img"
          aria-label="JAPA — The Living Human World"
        >
          <rect x="0" y="10" width="4" height="62" fill="#d99b43" />
          <path
            d="M18 14 H56 V24 H44 V54 C44 64 37 70 26 70 C19 70 14 67 11 62 L19 55 C21 58 23 60 26 60 C31 60 33 57 33 51 V24 H18 Z"
            fill="#f4f1ea"
          />
          <path
            d="M72 69 L95 14 H107 L130 69 H118 L113 56 H89 L84 69 Z M93 46 H109 L101 26 Z"
            fill="#f4f1ea"
          />
          <path
            d="M142 14 H172 C185 14 193 21 193 32 C193 43 185 50 172 50 H154 V69 H142 Z M154 24 V40 H171 C177 40 181 37 181 32 C181 27 177 24 171 24 Z"
            fill="#f4f1ea"
          />
          <path
            d="M201 69 L224 14 H236 L259 69 H247 L242 56 H218 L213 69 Z M222 46 H238 L230 26 Z"
            fill="#f4f1ea"
          />
          <rect x="272" y="59" width="10" height="10" fill="#d99b43" />
        </svg>

        <p className="text-sm sm:text-[15px] leading-relaxed text-[#d4cfc3] mb-6">
          Choose any enabled launch city to enter a connected 3D district with drivable vehicles,
          enterable furnished buildings, and independent inhabitants.
        </p>

        {/* Multi-City Starting Selector */}
        <div className="mb-6">
          <div className="text-xs font-medium text-[#a8a397] mb-2.5">
            Starting City Roster · {activeCity.countryName} · {activeCity.timezoneLabel}
          </div>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Select starting city">
            {CITY_CATALOGUE.map((city) => {
              const isAvailable = city.availability === 'available';
              const isSelected = city.cityId === selectedCityId;
              return (
                <button
                  key={city.cityId}
                  type="button"
                  disabled={!isAvailable}
                  aria-pressed={isSelected}
                  onClick={() => isAvailable && onSelectCity(city.cityId)}
                  className={`text-left px-3.5 py-2.5 rounded-md border transition-colors whitespace-nowrap ${
                    !isAvailable
                      ? 'border-white/10 bg-[#141820]/70 text-[#727780] cursor-not-allowed'
                      : isSelected
                        ? 'border-[#d99b43] bg-[#221c14] text-[#f6f3ec]'
                        : 'border-white/15 bg-[#12161d]/85 text-[#d4cfc3] hover:border-white/35 hover:text-white cursor-pointer'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-display font-semibold text-sm">{city.displayName}</span>
                    <span className="text-[11px] font-mono-num text-[#9f9a8e]">
                      {isAvailable ? city.countryCode : 'Soon'}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#a5a095] truncate mt-0.5">
                    {city.districtName}
                  </div>
                </button>
              );
            })}
          </div>
          <p className="text-xs text-[#b5b0a4] mt-3 leading-relaxed">
            {activeCity.summary}
          </p>
        </div>

        {/* Primary Start CTA */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStart();
            }}
            className="px-6 py-3 rounded-md bg-[#d99b43] hover:bg-[#e5aa53] text-[#111317] font-display font-semibold text-sm tracking-wide transition-colors cursor-pointer whitespace-nowrap"
          >
            {hasSavedState ? `Enter ${activeCity.displayName}` : `Start in ${activeCity.displayName}`}
          </button>
          <span className="text-xs text-[#a5a095]">Press Enter or Space</span>
        </div>
      </div>

      {/* Bottom flat borderless control hint */}
      <div className="px-8 pb-5 flex items-center justify-between text-xs text-[#c7c2b6] hud-text-shadow">
        <span>WASD Move · Shift Sprint · Drag Look · E Interact / Drive · C Character · L Environment · V Camera</span>
      </div>
    </div>
  );
};
