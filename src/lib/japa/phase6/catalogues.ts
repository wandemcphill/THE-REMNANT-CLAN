import type { CityId } from '@/games/japa/studio/contracts/types';
import {
  PHASE6_ATTEND_EVENT_FAVOR_AWARD,
  SharedSocialEvent,
  SoftGiftDef,
} from './types';

/**
 * Non-monetary soft gifts exchanged using social Favor (zero Coin, wallet, or prices).
 */
export const SOFT_GIFTS_CATALOGUE: readonly SoftGiftDef[] = Object.freeze([
  {
    giftId: 'gift.global.warm_note',
    name: 'Handwritten Encouragement Card',
    cityScope: 'global',
    description: 'A thoughtful note acknowledging a friend’s hard week or milestone.',
    favorCost: 1,
    category: 'encouragement',
  },
  {
    giftId: 'gift.global.coffee_treat',
    name: 'Neighborhood Coffee Favor',
    cityScope: 'global',
    description: 'Leave a warm drink on hold at the local café counter for a neighbor.',
    favorCost: 2,
    category: 'hospitality',
  },
  {
    giftId: 'gift.global.city_mixtape',
    name: 'Curated City Playlist Exchange',
    cityScope: 'global',
    description: 'Share a hand-picked evening soundtrack from your current district.',
    favorCost: 2,
    category: 'culture',
  },
  {
    giftId: 'gift.lagos.zobo_pitcher',
    name: 'Chilled Spiced Zobo Pitcher',
    cityScope: 'lagos',
    description: 'Bring hibiscus, ginger, and pineapple refreshment to a Victoria Island gathering.',
    favorCost: 3,
    category: 'hospitality',
  },
  {
    giftId: 'gift.london.bookshop_edition',
    name: 'Shoreditch Small-Press Zine',
    cityScope: 'london',
    description: 'An illustrated Redchurch neighborhood booklet traded among regulars.',
    favorCost: 3,
    category: 'culture',
  },
  {
    giftId: 'gift.atlanta.peach_basket',
    name: 'Midtown Peach & Honey Basket',
    cityScope: 'atlanta',
    description: 'A welcoming housewarming gesture shared across Piedmont Lofts.',
    favorCost: 3,
    category: 'hospitality',
  },
  {
    giftId: 'gift.global.home_cooked_plate',
    name: 'Home-Cooked Dinner Plate',
    cityScope: 'global',
    description: 'Drop off a freshly cooked meal so a busy friend can rest tonight.',
    favorCost: 4,
    category: 'craft',
  },
]);

export function getSoftGift(giftId: string): SoftGiftDef | undefined {
  return SOFT_GIFTS_CATALOGUE.find((g) => g.giftId === giftId);
}

export function listSoftGiftsForCity(cityId: CityId): SoftGiftDef[] {
  return SOFT_GIFTS_CATALOGUE.filter(
    (g) => g.cityScope === 'global' || g.cityScope === cityId,
  );
}

export function createStarterSharedEvents(nowIso: string): SharedSocialEvent[] {
  return [
    {
      eventId: 'evt_lagos_vi_coffee_circle',
      cityId: 'lagos',
      title: 'Victoria Island Crescent Coffee & Stories',
      hostId: 'npc_lagos_adaora',
      hostName: 'Adaora Nwosu',
      venueLabel: 'Buka & Espresso Corner',
      category: 'food_and_coffee',
      description: 'Open-table afternoon check-in for newcomers, creatives, and builders in VI.',
      startsLabel: 'Open Today · Drop-in',
      createdAtIso: nowIso,
      attendeeIds: ['npc_lagos_adaora', 'npc_lagos_zainab'],
      attendeeNames: ['Adaora Nwosu', 'Zainab Ibrahim'],
      attendanceFavorAward: PHASE6_ATTEND_EVENT_FAVOR_AWARD,
      isAsyncFriendly: true,
    },
    {
      eventId: 'evt_lagos_plaza_walk',
      cityId: 'lagos',
      title: 'Waterfront Dusk Art & Promenade Walk',
      hostId: 'npc_lagos_zainab',
      hostName: 'Zainab Ibrahim',
      venueLabel: 'VI Crescent Plaza Board',
      category: 'arts_and_music',
      description: 'Stroll the crescent at golden hour, trade sketching notes, and meet neighbors.',
      startsLabel: 'This Evening · 17:30 WAT',
      createdAtIso: nowIso,
      attendeeIds: ['npc_lagos_zainab', 'npc_lagos_tunde'],
      attendeeNames: ['Zainab Ibrahim', 'Tunde Balogun'],
      attendanceFavorAward: PHASE6_ATTEND_EVENT_FAVOR_AWARD,
      isAsyncFriendly: true,
    },
    {
      eventId: 'evt_london_redchurch_exchange',
      cityId: 'london',
      title: 'Redchurch Roastery Book & Tea Exchange',
      hostId: 'npc_london_priya',
      hostName: 'Priya Patel',
      venueLabel: 'Thames Roastery & Bakery',
      category: 'community_circle',
      description: 'Leave a recommendation, borrow a paperback, and meet fellow Shoreditch residents.',
      startsLabel: 'Open Today · Drop-in',
      createdAtIso: nowIso,
      attendeeIds: ['npc_london_priya', 'npc_london_chidinma'],
      attendeeNames: ['Priya Patel', 'Chidinma Okafor'],
      attendanceFavorAward: PHASE6_ATTEND_EVENT_FAVOR_AWARD,
      isAsyncFriendly: true,
    },
    {
      eventId: 'evt_london_yoga_deck',
      cityId: 'london',
      title: 'Courtyard Mobility & Calm Breathing Session',
      hostId: 'npc_london_chidinma',
      hostName: 'Chidinma Okafor',
      venueLabel: 'Redchurch Fitness & Yoga Deck',
      category: 'wellness_group',
      description: 'Low-pressure stretching and recovery meetup for shift workers and neighbors.',
      startsLabel: 'Morning & Dusk · Async Welcome',
      createdAtIso: nowIso,
      attendeeIds: ['npc_london_chidinma', 'npc_london_oliver'],
      attendeeNames: ['Chidinma Okafor', 'Oliver Grant'],
      attendanceFavorAward: PHASE6_ATTEND_EVENT_FAVOR_AWARD,
      isAsyncFriendly: true,
    },
    {
      eventId: 'evt_atlanta_patio_acoustic',
      cityId: 'atlanta',
      title: 'Peachtree Acoustic Patio Listening Circle',
      hostId: 'npc_atl_marcus',
      hostName: 'Marcus Reid',
      venueLabel: 'Peachtree Provisions & Coffee',
      category: 'arts_and_music',
      description: 'Unplugged studio previews, warm peach tea, and community feedback.',
      startsLabel: 'Open Today · Drop-in',
      createdAtIso: nowIso,
      attendeeIds: ['npc_atl_marcus', 'npc_atl_elena'],
      attendeeNames: ['Marcus Reid', 'Elena Morales'],
      attendanceFavorAward: PHASE6_ATTEND_EVENT_FAVOR_AWARD,
      isAsyncFriendly: true,
    },
    {
      eventId: 'evt_atlanta_park_shootaround',
      cityId: 'atlanta',
      title: 'Midtown Neighbor Shootaround & Coffee',
      hostId: 'npc_atl_devon',
      hostName: 'Devon Brooks',
      venueLabel: 'Peachtree Park Basketball Circuit',
      category: 'wellness_group',
      description: 'Friendly half-court warmups followed by introductions on the promenade.',
      startsLabel: 'Afternoon · Async Welcome',
      createdAtIso: nowIso,
      attendeeIds: ['npc_atl_devon', 'npc_atl_marcus'],
      attendeeNames: ['Devon Brooks', 'Marcus Reid'],
      attendanceFavorAward: PHASE6_ATTEND_EVENT_FAVOR_AWARD,
      isAsyncFriendly: true,
    },
  ];
}
