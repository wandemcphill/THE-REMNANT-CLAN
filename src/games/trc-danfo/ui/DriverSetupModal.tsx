/**
 * TRC Danfo — Driver Customisation Modal (Connected Live to 3D Driver Rig)
 * Allows configuring gender, face/beard, body build, hairstyle, skin tone, clothing, footwear & accessories.
 */

import React, { useState } from 'react';
import type { DriverCustomization } from '../types';
import { SHIRT_COLORS, SKIN_TONES } from '../game/config/gameData';

interface DriverSetupModalProps {
  initialDriver: DriverCustomization;
  startingCapitalNaira: number;
  onConfirm: (driver: DriverCustomization) => void;
  onBack: () => void;
}

export const DriverSetupModal: React.FC<DriverSetupModalProps> = ({
  initialDriver,
  startingCapitalNaira,
  onConfirm,
  onBack,
}) => {
  const [driver, setDriver] = useState<DriverCustomization>({ ...initialDriver });

  return (
    <div
      className="absolute inset-0 z-30 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(10, 12, 16, 0.86)' }}
    >
      <div
        className="w-full max-w-2xl rounded border border-white/15 text-neutral-100 overflow-hidden"
        style={{ backgroundColor: '#13161c' }}
      >
        {/* Header with Danfo stripe */}
        <div className="px-6 py-4 bg-[#f4b806] text-neutral-950 flex items-center justify-between">
          <div>
            <h2 className="font-display text-2xl font-extrabold tracking-wide uppercase leading-none">
              Driver Customisation
            </h2>
            <p className="text-xs font-semibold text-neutral-900 mt-0.5">
              Your driver appears live inside your vehicle and on foot across Lagos
            </p>
          </div>
          <div className="text-right font-mono-num">
            <div className="text-[10px] uppercase font-bold opacity-80">Starting Capital</div>
            <div className="text-lg font-extrabold">₦{startingCapitalNaira.toLocaleString()}</div>
          </div>
        </div>

        <div className="p-6 space-y-5 max-h-[70vh] overflow-y-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="driver-name" className="block text-xs font-semibold text-neutral-300 mb-1.5">
                Driver Name
              </label>
              <input
                id="driver-name"
                type="text"
                value={driver.name}
                onChange={(e) => setDriver({ ...driver, name: e.target.value })}
                className="w-full px-3 py-2 rounded bg-neutral-900 border border-neutral-700 text-sm text-white focus:outline-none focus:border-[#f4b806]"
              />
            </div>

            <div>
              <span className="block text-xs font-semibold text-neutral-300 mb-1.5">Gender</span>
              <div className="grid grid-cols-2 gap-2">
                {(['male', 'female'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() =>
                      setDriver({
                        ...driver,
                        gender: g,
                        hairstyle: g === 'female' ? 'braids' : 'low_cut',
                        facialHair: g === 'female' ? 'none' : driver.facialHair,
                      })
                    }
                    className={`py-2 text-xs font-semibold rounded border capitalize cursor-pointer ${
                      driver.gender === g
                        ? 'bg-[#f4b806] text-neutral-950 border-[#f4b806]'
                        : 'bg-neutral-900 text-neutral-300 border-neutral-700'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Skin Tone & Build */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <span className="block text-xs font-semibold text-neutral-300 mb-1.5">Skin Tone</span>
              <div className="flex items-center gap-2">
                {SKIN_TONES.map((tone) => (
                  <button
                    key={tone.hex}
                    type="button"
                    aria-label={`Skin tone ${tone.label}`}
                    onClick={() => setDriver({ ...driver, skinTone: tone.hex })}
                    className={`w-8 h-8 rounded-full border-2 cursor-pointer ${
                      driver.skinTone === tone.hex ? 'border-[#f4b806] scale-110' : 'border-neutral-700'
                    }`}
                    style={{ backgroundColor: tone.hex }}
                  />
                ))}
              </div>
            </div>

            <div>
              <span className="block text-xs font-semibold text-neutral-300 mb-1.5">Body Build</span>
              <div className="grid grid-cols-3 gap-2">
                {(['slim', 'average', 'broad'] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    onClick={() => setDriver({ ...driver, build: b })}
                    className={`py-1.5 text-xs font-semibold rounded border capitalize cursor-pointer ${
                      driver.build === b
                        ? 'bg-[#f4b806] text-neutral-950 border-[#f4b806]'
                        : 'bg-neutral-900 text-neutral-300 border-neutral-700'
                    }`}
                  >
                    {b}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Hairstyle & Facial Hair */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="driver-hair" className="block text-xs font-semibold text-neutral-300 mb-1.5">
                Hairstyle / Headwear
              </label>
              <select
                id="driver-hair"
                value={driver.hairstyle}
                onChange={(e) =>
                  setDriver({
                    ...driver,
                    hairstyle: e.target.value as DriverCustomization['hairstyle'],
                  })
                }
                className="w-full px-3 py-2 rounded bg-neutral-900 border border-neutral-700 text-sm text-white"
              >
                <option value="low_cut">Clean Low Cut</option>
                <option value="afro">Natural Afro</option>
                <option value="braids">Lagos Braids</option>
                <option value="locs">Locs</option>
                <option value="cap">Street Cap</option>
                <option value="headwrap">Gele / Headwrap</option>
              </select>
            </div>

            <div>
              <label htmlFor="driver-facial" className="block text-xs font-semibold text-neutral-300 mb-1.5">
                Facial Hair
              </label>
              <select
                id="driver-facial"
                disabled={driver.gender === 'female'}
                value={driver.facialHair}
                onChange={(e) =>
                  setDriver({
                    ...driver,
                    facialHair: e.target.value as DriverCustomization['facialHair'],
                  })
                }
                className="w-full px-3 py-2 rounded bg-neutral-900 border border-neutral-700 text-sm text-white disabled:opacity-50"
              >
                <option value="none">Clean Shaven</option>
                <option value="stubble">Light Stubble</option>
                <option value="goatee">Goatee</option>
                <option value="full_beard">Full Beard</option>
              </select>
            </div>
          </div>

          {/* Lagos Streetwear Outfit & Accessory */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <span className="block text-xs font-semibold text-neutral-300 mb-1.5">Shirt Color</span>
              <div className="flex items-center gap-2">
                {SHIRT_COLORS.map((col) => (
                  <button
                    key={col.hex}
                    type="button"
                    aria-label={`Shirt color ${col.label}`}
                    onClick={() => setDriver({ ...driver, shirtColor: col.hex })}
                    className={`w-7 h-7 rounded border-2 cursor-pointer ${
                      driver.shirtColor === col.hex ? 'border-[#f4b806] scale-110' : 'border-neutral-700'
                    }`}
                    style={{ backgroundColor: col.hex }}
                  />
                ))}
              </div>
            </div>

            <div>
              <label htmlFor="driver-accessory" className="block text-xs font-semibold text-neutral-300 mb-1.5">
                Accessory & Footwear
              </label>
              <div className="grid grid-cols-2 gap-2">
                <select
                  id="driver-accessory"
                  value={driver.accessory}
                  onChange={(e) =>
                    setDriver({
                      ...driver,
                      accessory: e.target.value as DriverCustomization['accessory'],
                    })
                  }
                  className="px-2.5 py-2 rounded bg-neutral-900 border border-neutral-700 text-xs text-white"
                >
                  <option value="wristwatch">Wristwatch</option>
                  <option value="sunglasses">Sunglasses</option>
                  <option value="none">No Accessory</option>
                </select>
                <select
                  aria-label="Footwear"
                  value={driver.footwear}
                  onChange={(e) =>
                    setDriver({
                      ...driver,
                      footwear: e.target.value as DriverCustomization['footwear'],
                    })
                  }
                  className="px-2.5 py-2 rounded bg-neutral-900 border border-neutral-700 text-xs text-white"
                >
                  <option value="trainers">Trainers</option>
                  <option value="sandals">Sandals</option>
                  <option value="loafers">Loafers</option>
                </select>
              </div>
            </div>
          </div>

          <div className="p-3 rounded bg-neutral-900 border border-white/10 text-xs text-neutral-300">
            <strong>Career Rule:</strong> You start with <strong>₦480,000</strong> and{' '}
            <strong>no free vehicle</strong>. Next step: enter Lagos and purchase your first{' '}
            <strong>Keke Napep (₦450,000)</strong> from the Garage Dealership to start picking up
            passengers.
          </div>
        </div>

        <div className="px-6 py-4 border-t border-white/10 flex items-center justify-between bg-neutral-950/60">
          <button
            type="button"
            onClick={onBack}
            className="px-4 py-2 text-xs font-semibold text-neutral-300 hover:text-white cursor-pointer"
          >
            Back to Title
          </button>
          <button
            type="button"
            onClick={() =>
              onConfirm({ ...driver, name: driver.name.trim() || 'Tunde Balogun' })
            }
            className="px-6 py-2.5 bg-[#f4b806] hover:bg-[#ffca28] text-neutral-950 font-bold text-xs uppercase tracking-wider rounded cursor-pointer"
          >
            Enter Lagos & Buy First Keke
          </button>
        </div>
      </div>
    </div>
  );
};
