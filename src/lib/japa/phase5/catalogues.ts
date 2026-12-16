import type { CityId } from '@/games/japa/studio/contracts/types';
import type {
  DiscoverablePeer,
  LobbyPeerPresence,
  PhoneContact,
  PhoneInvitation,
  PhoneMessageThread,
} from './types';

export function buildVirtualPhoneIdentity(characterId: string, preferredName: string) {
  const slug = preferredName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '')
    .slice(0, 18) || 'resident';
  let hash = 0;
  for (let i = 0; i < characterId.length; i++) {
    hash = (hash * 31 + characterId.charCodeAt(i)) % 9000;
  }
  const code = 1000 + Math.abs(hash);
  return {
    handle: `@${slug}.japa`,
    virtualCode: `JAPA-${code}`,
  };
}

export function createStarterContacts(nowIso: string): PhoneContact[] {
  return [
    {
      contactId: 'npc_lagos_adaora',
      displayName: 'Adaora Nwosu',
      handle: '@adaora.vi',
      ageYears: 29,
      occupation: 'Fintech Product Lead',
      cityId: 'lagos',
      source: 'world_character',
      muted: false,
      blocked: false,
      reported: false,
      addedAtIso: nowIso,
    },
    {
      contactId: 'npc_lagos_zainab',
      displayName: 'Zainab Ibrahim',
      handle: '@zainab.gallery',
      ageYears: 31,
      occupation: 'Market & Gallery Curator',
      cityId: 'lagos',
      source: 'world_character',
      muted: false,
      blocked: false,
      reported: false,
      addedAtIso: nowIso,
    },
    {
      contactId: 'npc_london_chidinma',
      displayName: 'Chidinma Okafor',
      handle: '@chidinma.ldn',
      ageYears: 30,
      occupation: 'NHS Specialist Nurse',
      cityId: 'london',
      source: 'world_character',
      muted: false,
      blocked: false,
      reported: false,
      addedAtIso: nowIso,
    },
    {
      contactId: 'npc_atl_marcus',
      displayName: 'Marcus Reid',
      handle: '@marcus.midtown',
      ageYears: 28,
      occupation: 'Audio Producer',
      cityId: 'atlanta',
      source: 'world_character',
      muted: false,
      blocked: false,
      reported: false,
      addedAtIso: nowIso,
    },
  ];
}

export function createStarterThreads(nowIso: string): PhoneMessageThread[] {
  return [
    {
      contactId: 'npc_lagos_adaora',
      contactName: 'Adaora Nwosu',
      lastMessageAtIso: nowIso,
      messages: [
        {
          messageId: 'p5_msg_init_1',
          senderId: 'npc_lagos_adaora',
          senderName: 'Adaora Nwosu',
          atIso: nowIso,
          kind: 'text',
          body: 'Welcome to Victoria Island Crescent! Check the Plaza Board if you want to catch the evening coffee circle.',
          read: false,
        },
      ],
    },
    {
      contactId: 'npc_london_chidinma',
      contactName: 'Chidinma Okafor',
      lastMessageAtIso: nowIso,
      messages: [
        {
          messageId: 'p5_msg_init_2',
          senderId: 'npc_london_chidinma',
          senderName: 'Chidinma Okafor',
          atIso: nowIso,
          kind: 'text',
          body: 'Whenever you fly into Redchurch Terrace, message me — Thames Roastery has fresh pastries until six.',
          read: true,
        },
      ],
    },
    {
      contactId: 'npc_atl_marcus',
      contactName: 'Marcus Reid',
      lastMessageAtIso: nowIso,
      messages: [
        {
          messageId: 'p5_msg_init_3',
          senderId: 'npc_atl_marcus',
          senderName: 'Marcus Reid',
          atIso: nowIso,
          kind: 'text',
          body: 'Peachtree Midtown acoustic patio starts soon — drop by the lobby node when you are around.',
          read: true,
        },
      ],
    },
  ];
}

/**
 * Adult-only (ageYears >= 24) discoverable district peers & local predictive lobby peers.
 * Clearly labeled `local_predictive` until TRC's realtime district presence launches.
 */
export const PHASE5_DISCOVERABLE_PEERS: readonly DiscoverablePeer[] = Object.freeze([
  {
    peerId: 'peer_lagos_segun',
    displayName: 'Segun Adeyemi',
    handle: '@segun.lagos',
    ageYears: 30,
    occupation: 'Marine Architect',
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    activityHint: 'Reviewing sketches near the Plaza Board',
    lobbyNodeLabel: 'VI Crescent Plaza Node',
    introduced: false,
    contactExchanged: false,
    declined: false,
    blocked: false,
  },
  {
    peerId: 'peer_lagos_amaka',
    displayName: 'Amaka Eze',
    handle: '@amaka.vi',
    ageYears: 27,
    occupation: 'Independent Roaster',
    cityId: 'lagos',
    districtId: 'lagos_vi_waterfront',
    activityHint: 'Hosting afternoon tasting at Buka & Espresso',
    lobbyNodeLabel: 'Buka & Espresso Patio Node',
    introduced: false,
    contactExchanged: false,
    declined: false,
    blocked: false,
  },
  {
    peerId: 'peer_london_theo',
    displayName: 'Theo Bennett',
    handle: '@theo.shoreditch',
    ageYears: 33,
    occupation: 'Bookbinder & Archivist',
    cityId: 'london',
    districtId: 'london_shoreditch_terrace',
    activityHint: 'Browsing community flyers at Redchurch Plaza',
    lobbyNodeLabel: 'Redchurch Terrace Plaza Node',
    introduced: false,
    contactExchanged: false,
    declined: false,
    blocked: false,
  },
  {
    peerId: 'peer_london_nadia',
    displayName: 'Nadia Mensah',
    handle: '@nadia.ldn',
    ageYears: 29,
    occupation: 'Urban Planner',
    cityId: 'london',
    districtId: 'london_shoreditch_terrace',
    activityHint: 'Walking near the Redchurch Fitness Deck',
    lobbyNodeLabel: 'Thames Roastery Corner Node',
    introduced: false,
    contactExchanged: false,
    declined: false,
    blocked: false,
  },
  {
    peerId: 'peer_atl_camille',
    displayName: 'Camille Brooks',
    handle: '@camille.atl',
    ageYears: 31,
    occupation: 'Documentary Photographer',
    cityId: 'atlanta',
    districtId: 'atlanta_midtown_peachtree',
    activityHint: 'Capturing golden hour along Peachtree Promenade',
    lobbyNodeLabel: 'Peachtree Plaza Node',
    introduced: false,
    contactExchanged: false,
    declined: false,
    blocked: false,
  },
  {
    peerId: 'peer_atl_malik',
    displayName: 'Malik Henderson',
    handle: '@malik.peachtree',
    ageYears: 28,
    occupation: 'Community Coach',
    cityId: 'atlanta',
    districtId: 'atlanta_midtown_peachtree',
    activityHint: 'Organizing pickup drills at Peachtree Park',
    lobbyNodeLabel: 'Midtown Courtyard Node',
    introduced: false,
    contactExchanged: false,
    declined: false,
    blocked: false,
  },
]);

export function createStarterLobbyPeers(): LobbyPeerPresence[] {
  return PHASE5_DISCOVERABLE_PEERS.map((p, idx) => ({
    peerId: p.peerId,
    displayName: p.displayName,
    handle: p.handle,
    ageYears: p.ageYears,
    cityId: p.cityId,
    districtId: p.districtId,
    status: idx % 3 === 1 ? 'busy' : 'available',
    nodeLabel: p.lobbyNodeLabel,
    mode: 'local_predictive',
  }));
}

export function createStarterInvitations(nowIso: string): PhoneInvitation[] {
  const expiresMs = Date.parse(nowIso) + 24 * 60 * 60 * 1000;
  const expiresAtIso = new Date(Number.isFinite(expiresMs) ? expiresMs : Date.now() + 86400000).toISOString();
  return [
    {
      invitationId: 'p5_inv_lagos_coffee',
      fromContactId: 'npc_lagos_adaora',
      fromName: 'Adaora Nwosu',
      cityId: 'lagos',
      venueLabel: 'Buka & Espresso Corner',
      title: 'Waterfront Espresso Catch-up',
      note: 'Grab a quiet table and share notes on Victoria Island opportunities.',
      createdAtIso: nowIso,
      expiresAtIso,
      status: 'pending',
    },
    {
      invitationId: 'p5_inv_london_roast',
      fromContactId: 'npc_london_chidinma',
      fromName: 'Chidinma Okafor',
      cityId: 'london',
      venueLabel: 'Thames Roastery & Bakery',
      title: 'Redchurch Morning Flat White',
      note: 'Quick catch-up before afternoon hospital rounds.',
      createdAtIso: nowIso,
      expiresAtIso,
      status: 'pending',
    },
    {
      invitationId: 'p5_inv_atl_patio',
      fromContactId: 'npc_atl_marcus',
      fromName: 'Marcus Reid',
      cityId: 'atlanta',
      venueLabel: 'Peachtree Provisions & Coffee',
      title: 'Midtown Acoustic Listening',
      note: 'Testing a fresh beat set on the patio — open invite.',
      createdAtIso: nowIso,
      expiresAtIso,
      status: 'pending',
    },
  ];
}

export function getDistrictLobbyNodeName(cityId: CityId): string {
  if (cityId === 'london') return 'Redchurch Terrace Plaza Node';
  if (cityId === 'atlanta') return 'Peachtree Midtown Plaza Node';
  return 'VI Crescent Plaza Node';
}

export function getDistrictLobbyId(cityId: CityId): string {
  if (cityId === 'london') return 'lobby_london_shoreditch_01';
  if (cityId === 'atlanta') return 'lobby_atlanta_peachtree_01';
  return 'lobby_lagos_vi_01';
}
