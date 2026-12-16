import React from 'react';
import { Dumbbell, Utensils, X } from 'lucide-react';
import {
  CityId,
  DailyLifeMenuContext,
} from '../contracts/types';
import {
  ExerciseVenueKind,
  FoodVenueKind,
  listFoodForCity,
  listGymForCity,
  VitalKey,
  VitalMap,
} from '@/lib/japa/phase2';

interface DailyLifeMenuModalProps {
  menu: DailyLifeMenuContext;
  cityId: CityId;
  vitals: VitalMap;
  onSelectFood: (itemId: string) => void;
  onSelectGym: (activityId: string) => void;
  onClose: () => void;
}

const VITAL_SHORT_LABELS: Record<VitalKey, string> = {
  hunger: 'Hunger',
  hydration: 'Hydration',
  sleep: 'Sleep',
  energy: 'Energy',
  hygiene: 'Hygiene',
  fitness: 'Fitness',
  health: 'Health',
};

function formatVitalDeltas(deltas: Partial<Record<VitalKey, number>>): string {
  const parts: string[] = [];
  for (const [k, raw] of Object.entries(deltas) as [VitalKey, number | undefined][]) {
    if (typeof raw !== 'number' || raw === 0) continue;
    const sign = raw > 0 ? '+' : '';
    parts.push(`${VITAL_SHORT_LABELS[k]} ${sign}${raw}`);
  }
  return parts.join(' · ');
}

function isFoodVenue(venue: DailyLifeMenuContext['venue']): venue is FoodVenueKind {
  return venue === 'cafe_counter' || venue === 'home_stove' || venue === 'home_fridge';
}

export const DailyLifeMenuModal: React.FC<DailyLifeMenuModalProps> = ({
  menu,
  cityId,
  vitals,
  onSelectFood,
  onSelectGym,
  onClose,
}) => {
  const foodVenue = isFoodVenue(menu.venue);
  const foodItems = foodVenue
    ? listFoodForCity(cityId)
        .filter((item) => item.venues.includes(menu.venue as FoodVenueKind))
        .sort((a, b) => (a.cityScope === cityId ? -1 : 0) - (b.cityScope === cityId ? -1 : 0))
    : [];
  const gymActivities = !foodVenue
    ? listGymForCity(cityId)
        .filter((act) => act.venues.includes(menu.venue as ExerciseVenueKind))
        .sort((a, b) => (a.cityScope === cityId ? -1 : 0) - (b.cityScope === cityId ? -1 : 0))
    : [];

  return (
    <div
      role="dialog"
      aria-label={menu.title}
      data-testid="japa-daily-life-menu"
      className="pointer-events-auto w-[min(92vw,470px)] rounded-md border border-[#d99b43]/55 text-[#f4f1ea] shadow-2xl"
      style={{ backgroundColor: 'rgba(13, 16, 22, 0.94)' }}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 px-4 py-3 border-b border-white/10">
        <div className="flex items-start gap-2.5 min-w-0">
          {foodVenue ? (
            <Utensils className="w-4 h-4 text-[#d99b43] mt-0.5 shrink-0" />
          ) : (
            <Dumbbell className="w-4 h-4 text-[#d99b43] mt-0.5 shrink-0" />
          )}
          <div className="min-w-0">
            <h2 className="font-display font-semibold text-sm text-[#f7f4ec] truncate">
              {menu.title}
            </h2>
            <p className="text-xs text-[#aba598] truncate">{menu.subtitle}</p>
          </div>
        </div>
        <button
          type="button"
          tabIndex={-1}
          aria-label="Close daily life menu"
          onClick={(e) => {
            e.currentTarget.blur();
            onClose();
          }}
          className="h-7 px-2 rounded border border-white/12 text-xs text-[#c7c1b5] hover:text-white hover:border-white/30 flex items-center gap-1 cursor-pointer shrink-0"
        >
          <X className="w-3.5 h-3.5" />
          <span>Esc</span>
        </button>
      </div>

      {/* Item / Activity List */}
      <div className="p-3 max-h-[320px] overflow-y-auto flex flex-col gap-1.5">
        {foodVenue &&
          foodItems.map((item) => (
            <button
              key={item.itemId}
              type="button"
              tabIndex={-1}
              data-daily-item={item.itemId}
              onClick={(e) => {
                e.currentTarget.blur();
                onSelectFood(item.itemId);
              }}
              className="w-full text-left px-3 py-2.5 rounded border border-white/10 hover:border-[#d99b43] hover:bg-white/5 transition-colors cursor-pointer"
            >
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium text-xs sm:text-sm text-[#f5f2eb]">
                  {item.name}
                </span>
                <span className="text-[10px] uppercase tracking-wider text-[#a9a396] shrink-0">
                  {item.actionType === 'cook'
                    ? 'Cook'
                    : item.actionType === 'drink'
                      ? 'Drink'
                      : 'Meal'}
                </span>
              </div>
              <p className="text-[11px] text-[#aba598] mt-0.5">{item.description}</p>
              <div className="mt-1.5 text-[11px] font-mono-num text-[#d9a654]">
                {formatVitalDeltas(item.deltas)}
              </div>
            </button>
          ))}

        {!foodVenue &&
          gymActivities.map((act) => {
            const energyBlocked = vitals.energy < act.minEnergyRequired;
            return (
              <button
                key={act.activityId}
                type="button"
                tabIndex={-1}
                disabled={energyBlocked}
                data-daily-activity={act.activityId}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onSelectGym(act.activityId);
                }}
                className={`w-full text-left px-3 py-2.5 rounded border transition-colors ${
                  energyBlocked
                    ? 'border-white/8 opacity-55 cursor-not-allowed'
                    : 'border-white/10 hover:border-[#d99b43] hover:bg-white/5 cursor-pointer'
                }`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium text-xs sm:text-sm text-[#f5f2eb]">
                    {act.name}
                  </span>
                  <span className="text-[10px] uppercase tracking-wider text-[#a9a396] shrink-0">
                    {act.category}
                  </span>
                </div>
                <p className="text-[11px] text-[#aba598] mt-0.5">{act.description}</p>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono-num">
                  <span className="text-[#7ec28b]">
                    +{act.fitnessProgressGain}% Conditioning · {formatVitalDeltas(act.deltas)}
                  </span>
                  {energyBlocked && (
                    <span className="text-[#e27c6c]">
                      Needs Energy {act.minEnergyRequired}
                    </span>
                  )}
                </div>
              </button>
            );
          })}
      </div>
    </div>
  );
};
