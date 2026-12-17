import { SliceColorTheme, SpinMode, WheelSlice, WinnerMetadata } from './types';

export const NUM_SLICES = 24;
export const SLICE_ANGLE = (Math.PI * 2) / NUM_SLICES;
export const POINTER_ANGLE = -Math.PI / 2; // 12 o'clock in Canvas coordinates

/**
 * Five rich jewel-toned broadcast segment palettes.
 * Cycling 5 themes across 24 slices guarantees no two adjacent segments
 * (including slice #23 wrapping to slice #0) share the same color.
 */
export const JEWEL_THEMES: SliceColorTheme[] = [
  {
    name: 'Deep Gold',
    innerHex: '#7a4d0e',
    midHex: '#c68b24',
    outerHex: '#8d5b11',
    accentHex: '#ffe599',
    textHex: '#fff9e6',
  },
  {
    name: 'Imperial Rose',
    innerHex: '#63122f',
    midHex: '#b82558',
    outerHex: '#7a1639',
    accentHex: '#ffb0cb',
    textHex: '#fff0f5',
  },
  {
    name: 'Studio Emerald',
    innerHex: '#0b4a33',
    midHex: '#138a5e',
    outerHex: '#0d5e40',
    accentHex: '#88f7cb',
    textHex: '#ecfff7',
  },
  {
    name: 'Royal Violet',
    innerHex: '#351463',
    midHex: '#6c2cc4',
    outerHex: '#461a82',
    accentHex: '#d4b3ff',
    textHex: '#f7f0ff',
  },
  {
    name: 'Sky Sapphire',
    innerHex: '#0e3c6b',
    midHex: '#1d78c9',
    outerHex: '#13518c',
    accentHex: '#9ed9ff',
    textHex: '#eef8ff',
  },
];

export const WHEEL_SLICES: WheelSlice[] = Array.from({ length: NUM_SLICES }, (_, index) => {
  const theme = JEWEL_THEMES[index % JEWEL_THEMES.length];
  return {
    index,
    label: `#${index}`,
    shortCode: index < 10 ? `0${index}` : `${index}`,
    theme,
  };
});

export function getModeDisplayLabel(mode: SpinMode): string {
  switch (mode) {
    case 'official':
      return 'OFFICIAL SERVER WINNER';
    case 'mock-demo':
      return 'MOCK SERVER DEMO — NOT OFFICIAL';
    case 'warmup':
      return 'WARM-UP ENTERTAINMENT SPIN';
  }
}

export function createDefaultWinnerMetadata(targetIndex: number, mode: SpinMode): WinnerMetadata {
  const slice = WHEEL_SLICES[targetIndex];
  const modeText =
    mode === 'official'
      ? 'Official Server Draw'
      : mode === 'mock-demo'
        ? 'Mock Server Draw'
        : 'Warm-Up Entertainment';

  return {
    name: `Participant #${targetIndex}`,
    subtitle: `The Remnant Clan • ${slice.theme.name} Segment`,
    avatarText: slice.shortCode,
    avatarAccent: slice.theme.midHex,
    details: [
      { label: 'Target Slice', value: `Slice #${targetIndex} (${slice.theme.name})` },
      { label: 'Broadcast Mode', value: modeText },
      { label: 'Verification', value: mode === 'official' ? 'SERVER-VERIFIED' : 'DEMO-ONLY' },
      { label: 'Segment Code', value: `TRC-SLICE-${slice.shortCode}` },
    ],
  };
}
