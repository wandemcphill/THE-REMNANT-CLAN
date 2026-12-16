import type { CityId } from '@/games/japa/studio/contracts/types';
import type { FoodItemDef, GymActivityDef } from './types';

/**
 * Frozen Phase 2 Food & Beverage Catalogue (no currency/prices in Phase 2).
 * Global items are available in all cities; city-scoped items reflect local cuisine.
 */
export const PHASE2_FOOD_CATALOGUE: readonly FoodItemDef[] = [
  // Global staples
  {
    itemId: 'food.global.stove_simple_meal',
    name: 'Home-Cooked Rice & Greens',
    description: 'Warm stove-cooked balanced plate prepared in your residence kitchenette.',
    cityScope: 'global',
    actionType: 'cook',
    venues: ['home_stove'],
    deltas: { hunger: 32, hydration: 6, energy: 10, health: 2 },
    effectKind: 'well_fed',
    effectLabel: 'Home-cooked nourishment',
  },
  {
    itemId: 'food.global.home_leftovers',
    name: 'Chilled Fridge Leftovers',
    description: 'Quick reheated home meal from the refrigerator.',
    cityScope: 'global',
    actionType: 'eat',
    venues: ['home_fridge'],
    deltas: { hunger: 22, hydration: 4, energy: 6 },
  },
  {
    itemId: 'food.global.filtered_water',
    name: 'Filtered Water Glass',
    description: 'Clean hydration to restore fluid balance immediately.',
    cityScope: 'global',
    actionType: 'drink',
    venues: ['home_fridge', 'home_stove', 'cafe_counter'],
    deltas: { hydration: 34, energy: 4, health: 1 },
    effectKind: 'hydrated',
    effectLabel: 'Hydrated',
  },

  // Lagos — Victoria Island Crescent
  {
    itemId: 'food.lagos.jollof_plantain',
    name: 'Smoky Jollof & Fried Plantain',
    description: 'Signature Lagos spiced tomato rice served with sweet dodo and grilled protein.',
    cityScope: 'lagos',
    actionType: 'eat',
    venues: ['cafe_counter', 'home_stove'],
    deltas: { hunger: 38, hydration: 4, energy: 14, health: 2 },
    effectKind: 'well_fed',
    effectLabel: 'Satisfied (Jollof)',
  },
  {
    itemId: 'food.lagos.suya_wrap',
    name: 'Victoria Island Suya Wrap',
    description: 'Chargrilled yaji-spiced beef strips with red onions and cabbage in flatbread.',
    cityScope: 'lagos',
    actionType: 'eat',
    venues: ['cafe_counter'],
    deltas: { hunger: 30, energy: 12, hydration: -2 },
  },
  {
    itemId: 'food.lagos.zobo_chilled',
    name: 'Chilled Hibiscus Zobo',
    description: 'Spiced pineapple-ginger hibiscus infusion poured cold for the coastal heat.',
    cityScope: 'lagos',
    actionType: 'drink',
    venues: ['cafe_counter', 'home_fridge'],
    deltas: { hydration: 36, energy: 8, health: 2 },
    effectKind: 'hydrated',
    effectLabel: 'Refreshed (Zobo)',
  },
  {
    itemId: 'food.lagos.akara_pap',
    name: 'Warm Akara & Ogi (Pap)',
    description: 'Crisp black-eyed pea fritters paired with smooth fermented maize porridge.',
    cityScope: 'lagos',
    actionType: 'eat',
    venues: ['cafe_counter', 'home_stove'],
    deltas: { hunger: 28, hydration: 14, energy: 12, health: 2 },
  },

  // London — Redchurch Terrace
  {
    itemId: 'food.london.flat_white',
    name: 'Shoreditch Oat Flat White',
    description: 'Double ristretto with velvety steamed oat milk from Thames Roastery.',
    cityScope: 'london',
    actionType: 'drink',
    venues: ['cafe_counter'],
    deltas: { hydration: 16, energy: 22, sleep: 6 },
  },
  {
    itemId: 'food.london.full_english_plate',
    name: 'Redchurch Breakfast Plate',
    description: 'Sourdough toast, poached eggs, roasted tomatoes, mushrooms, and beans.',
    cityScope: 'london',
    actionType: 'eat',
    venues: ['cafe_counter', 'home_stove'],
    deltas: { hunger: 36, hydration: 6, energy: 14, health: 2 },
    effectKind: 'well_fed',
    effectLabel: 'Hearty breakfast',
  },
  {
    itemId: 'food.london.meat_pie_mash',
    name: 'East End Pie & Herbed Mash',
    description: 'Flaky shortcrust savoury pie with parsley mash and rich gravy.',
    cityScope: 'london',
    actionType: 'eat',
    venues: ['cafe_counter'],
    deltas: { hunger: 34, energy: 11, hydration: 2 },
  },
  {
    itemId: 'food.london.elderflower_spritz',
    name: 'Sparkling Elderflower Pressé',
    description: 'Crisp botanical English cordial over sparkling spring water.',
    cityScope: 'london',
    actionType: 'drink',
    venues: ['cafe_counter', 'home_fridge'],
    deltas: { hydration: 34, energy: 6, health: 1 },
    effectKind: 'hydrated',
    effectLabel: 'Refreshed',
  },

  // Atlanta — Peachtree Midtown
  {
    itemId: 'food.atlanta.grilled_chicken_bowl',
    name: 'Midtown Harvest Grain Bowl',
    description: 'Chargrilled herb chicken, roasted sweet potato, greens, and farro.',
    cityScope: 'atlanta',
    actionType: 'eat',
    venues: ['cafe_counter', 'home_stove'],
    deltas: { hunger: 35, hydration: 8, energy: 14, health: 3 },
    effectKind: 'well_fed',
    effectLabel: 'Balanced fuel',
  },
  {
    itemId: 'food.atlanta.peach_iced_tea',
    name: 'Georgia Peach Iced Tea',
    description: 'Lightly sweetened cold-steeped black tea with fresh peach infusion.',
    cityScope: 'atlanta',
    actionType: 'drink',
    venues: ['cafe_counter', 'home_fridge'],
    deltas: { hydration: 36, energy: 10 },
    effectKind: 'hydrated',
    effectLabel: 'Hydrated',
  },
  {
    itemId: 'food.atlanta.cold_brew_oat',
    name: 'Peachtree Cold Brew',
    description: 'Slow-steeped Midtown cold brew over ice for crisp afternoon focus.',
    cityScope: 'atlanta',
    actionType: 'drink',
    venues: ['cafe_counter'],
    deltas: { hydration: 18, energy: 24, sleep: 5 },
  },
  {
    itemId: 'food.atlanta.biscuit_egg_plate',
    name: 'Buttermilk Biscuit & Egg Plate',
    description: 'Warm flaky southern biscuit with folded eggs and fresh fruit cup.',
    cityScope: 'atlanta',
    actionType: 'eat',
    venues: ['cafe_counter', 'home_stove'],
    deltas: { hunger: 32, hydration: 6, energy: 12, health: 1 },
  },
];

/**
 * Frozen Phase 2 Gym & Exercise Catalogue (global + city-specific disciplines).
 */
export const PHASE2_GYM_CATALOGUE: readonly GymActivityDef[] = [
  {
    activityId: 'stretch',
    name: 'Mobility & Stretch Flow',
    description: 'Gentle joint mobility and breathing sequence on your home mat.',
    cityScope: 'global',
    category: 'flexibility',
    actionType: 'exercise',
    venues: ['home_mat', 'gym_station', 'park_circuit'],
    minEnergyRequired: 12,
    fitnessProgressGain: 14,
    deltas: { energy: -6, hydration: -5, hygiene: -3, health: 3 },
    cooldownSeconds: 10,
  },
  {
    activityId: 'gym.global.cardio_intervals',
    name: 'Cardio Conditioning Circuit',
    description: 'Sustained heart-rate intervals building aerobic stamina.',
    cityScope: 'global',
    category: 'cardio',
    actionType: 'gym_session',
    venues: ['gym_station', 'park_circuit'],
    minEnergyRequired: 24,
    fitnessProgressGain: 28,
    deltas: { energy: -18, hydration: -16, hunger: -10, hygiene: -14, health: 3 },
    cooldownSeconds: 15,
  },
  {
    activityId: 'gym.global.strength_training',
    name: 'Strength & Resistance Set',
    description: 'Compound pull-ups, dips, and weighted resistance training.',
    cityScope: 'global',
    category: 'strength',
    actionType: 'gym_session',
    venues: ['gym_station', 'home_mat'],
    minEnergyRequired: 26,
    fitnessProgressGain: 32,
    deltas: { energy: -20, hydration: -14, hunger: -12, hygiene: -12, health: 2 },
    cooldownSeconds: 15,
  },

  // City-specific signature fitness routines
  {
    activityId: 'gym.lagos.island_boxing',
    name: 'Victoria Island Heavy-Bag Boxing',
    description: 'High-tempo footwork and heavy-bag boxing rounds along the coastal breeze.',
    cityScope: 'lagos',
    category: 'sport',
    actionType: 'gym_session',
    venues: ['gym_station'],
    minEnergyRequired: 28,
    fitnessProgressGain: 36,
    deltas: { energy: -22, hydration: -18, hunger: -12, hygiene: -16, health: 4 },
    cooldownSeconds: 15,
  },
  {
    activityId: 'gym.london.shoreditch_yoga',
    name: 'Redchurch Courtyard Vinyasa Yoga',
    description: 'Controlled balance, core strength, and recovery flow in East London.',
    cityScope: 'london',
    category: 'flexibility',
    actionType: 'gym_session',
    venues: ['gym_station', 'home_mat'],
    minEnergyRequired: 18,
    fitnessProgressGain: 24,
    deltas: { energy: -12, hydration: -9, hunger: -6, hygiene: -7, health: 4 },
    cooldownSeconds: 12,
  },
  {
    activityId: 'gym.atlanta.peachtree_basketball',
    name: 'Peachtree Park Pickup Shootaround',
    description: 'Fast-paced half-court shooting drills and sprint transitions.',
    cityScope: 'atlanta',
    category: 'sport',
    actionType: 'exercise',
    venues: ['park_circuit', 'gym_station'],
    minEnergyRequired: 25,
    fitnessProgressGain: 34,
    deltas: { energy: -20, hydration: -17, hunger: -11, hygiene: -15, health: 4 },
    cooldownSeconds: 15,
  },
];

export function listFoodForCity(cityId: CityId): FoodItemDef[] {
  return PHASE2_FOOD_CATALOGUE.filter(
    (item) => item.cityScope === cityId || item.cityScope === 'global',
  );
}

export function listGymForCity(cityId: CityId): GymActivityDef[] {
  return PHASE2_GYM_CATALOGUE.filter(
    (act) => act.cityScope === cityId || act.cityScope === 'global',
  );
}

export function getFoodItem(itemId: string): FoodItemDef | undefined {
  return PHASE2_FOOD_CATALOGUE.find((item) => item.itemId === itemId);
}

export function getGymActivity(activityId: string): GymActivityDef | undefined {
  return PHASE2_GYM_CATALOGUE.find((act) => act.activityId === activityId);
}
