import type { TrcUserIdentity } from '../types';

const DEMO_ACCOUNT_KEY = 'trc_quiz_arena_demo_trc_account_v1';
const GUEST_SESSION_KEY = 'trc_quiz_arena_guest_session_v1';

export interface TrcDemoAccountOption {
  id: string;
  displayName: string;
  handle: string;
  regionLabel: string;
  isAuthenticated: true;
}

/**
 * Realistic TRC host-account presets used ONLY when the external TRC host app
 * does not inject a `currentUser` prop. Supports verifying strict per-user
 * question-history isolation and TRC account-bound player names.
 */
export const DEMO_TRC_ACCOUNTS: readonly TrcDemoAccountOption[] = [
  {
    id: 'trc_usr_fliptrybe',
    displayName: 'Fliptrybe',
    handle: '@fliptrybe',
    regionLabel: 'Lagos, NG',
    isAuthenticated: true,
  },
  {
    id: 'trc_usr_chidinma',
    displayName: 'Chidinma_TRC',
    handle: '@chidinma_trc',
    regionLabel: 'Abuja, NG',
    isAuthenticated: true,
  },
  {
    id: 'trc_usr_tunde_eko',
    displayName: 'TundeEko',
    handle: '@tunde_eko',
    regionLabel: 'Ikeja, NG',
    isAuthenticated: true,
  },
];

function safeStorage(): Storage | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

let memoryGuestId: string | null = null;
let memorySelectedAccountId: string | null = DEMO_TRC_ACCOUNTS[0].id;

function generateRandomGuestId(): string {
  const bytes = new Uint8Array(6);
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) {
      bytes[i] = Math.floor(Math.random() * 256);
    }
  }
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  return `guest_${hex}`;
}

/**
 * Returns or creates an anonymous local random guest session ID (never uses device fingerprinting).
 */
export function getOrCreateGuestIdentity(): TrcUserIdentity {
  const storage = safeStorage();
  if (storage) {
    try {
      const existing = storage.getItem(GUEST_SESSION_KEY);
      if (existing && existing.startsWith('guest_')) {
        return {
          id: existing,
          displayName: `Guest_${existing.slice(-4).toUpperCase()}`,
          isAuthenticated: false,
        };
      }
      const created = generateRandomGuestId();
      storage.setItem(GUEST_SESSION_KEY, created);
      return {
        id: created,
        displayName: `Guest_${created.slice(-4).toUpperCase()}`,
        isAuthenticated: false,
      };
    } catch {
      // fall through to memory
    }
  }
  if (!memoryGuestId) memoryGuestId = generateRandomGuestId();
  return {
    id: memoryGuestId,
    displayName: `Guest_${memoryGuestId.slice(-4).toUpperCase()}`,
    isAuthenticated: false,
  };
}

export function loadActiveTrcIdentity(
  injectedHostUser?: TrcUserIdentity | null
): TrcUserIdentity {
  // When embedded in the TRC host platform, always honour the injected account strictly.
  if (injectedHostUser && injectedHostUser.id && injectedHostUser.displayName) {
    return {
      ...injectedHostUser,
      displayName: injectedHostUser.displayName.trim(),
    };
  }
  if (injectedHostUser === null) {
    return getOrCreateGuestIdentity();
  }

  // Prototype standalone mode: read selected demo TRC account or guest mode
  const storage = safeStorage();
  let selectedId = memorySelectedAccountId;
  if (storage) {
    try {
      const saved = storage.getItem(DEMO_ACCOUNT_KEY);
      if (saved === '__guest__') {
        return getOrCreateGuestIdentity();
      }
      if (saved) selectedId = saved;
    } catch {
      // ignore
    }
  }

  const matched =
    DEMO_TRC_ACCOUNTS.find((a) => a.id === selectedId) ?? DEMO_TRC_ACCOUNTS[0];
  return {
    id: matched.id,
    displayName: matched.displayName,
    handle: matched.handle,
    isAuthenticated: true,
  };
}

export function switchDemoTrcAccount(accountId: string | 'guest'): TrcUserIdentity {
  const storage = safeStorage();
  if (accountId === 'guest') {
    memorySelectedAccountId = null;
    if (storage) {
      try {
        storage.setItem(DEMO_ACCOUNT_KEY, '__guest__');
      } catch {
        // ignore
      }
    }
    return getOrCreateGuestIdentity();
  }

  const found =
    DEMO_TRC_ACCOUNTS.find((a) => a.id === accountId) ?? DEMO_TRC_ACCOUNTS[0];
  memorySelectedAccountId = found.id;
  if (storage) {
    try {
      storage.setItem(DEMO_ACCOUNT_KEY, found.id);
    } catch {
      // ignore
    }
  }
  return {
    id: found.id,
    displayName: found.displayName,
    handle: found.handle,
    isAuthenticated: true,
  };
}
